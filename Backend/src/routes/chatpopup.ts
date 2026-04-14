import { Router, Request, Response, RequestHandler } from 'express';
import { ChatPrompt } from '../model/ChatPromptModel';
import { ChatHistory } from '../model/ChatHistoryModel';
import { Spiel } from '../model/SpielModel';
import { logger } from '../logger';
import { v4 as uuidv4 } from 'uuid';
import { Session, SessionData } from 'express-session';
import chromaService from '../service/ChromaService';
import { Genre } from '../model/GenreModel';

interface CustomRequest extends Request {
  session: Session & Partial<SessionData> & {
    userId?: string;
  };
}

interface GameRecommendation {
  name: string;
  description: string;
  background_image: string;
  rating: number;
  genres: { id: number; name: string }[];
  price: number;
}

const chatPopupRouter = Router();

// Initialer Prompt Setup
const setupInitialPrompt = async () => {
  try {
    // Prüfe ob bereits existiert
    const existingPrompt = await ChatPrompt.findOne({ type: 'initial' });
    if (!existingPrompt) {
      await ChatPrompt.create({
        type: 'initial',
        question: 'Hallo! Ich bin dein Gaming-Berater. Erzähl mir von deinen Spielevorlieben!',
        responseType: 'simple',
        nextPrompt: 'genre'
      });
      logger.info('Initialer ChatPrompt erstellt');
    }
  } catch (error) {
    logger.error('Fehler beim Erstellen des initialen Prompts:', error);
  }
};

// Führe Setup beim Start aus
setupInitialPrompt();

// Route für initialen Prompt
chatPopupRouter.get('/prompt/initial', (async (_req: Request, res: Response) => {
  try {
    const initialPrompt = await ChatPrompt.findOne({ type: 'initial' });
    if (!initialPrompt) {
      return res.status(404).json({ error: 'Initialer Prompt nicht gefunden' });
    }
    res.json(initialPrompt);
  } catch (error) {
    logger.error('Fehler beim Laden des initialen Prompts:', error);
    res.status(500).json({ error: 'Interner Server-Fehler' });
  }
}) as RequestHandler);

// Hauptroute für Chat-Interaktionen
chatPopupRouter.post('/interact', (async (req: CustomRequest, res: Response) => {
  try {
    const { message, currentPrompt, sessionId: clientSessionId } = req.body;
    const userId = req.session?.userId;
    
    // Validierung der Eingabe
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Ungültige Nachricht' });
    }
    
    console.log('🔍 Chat-Anfrage erhalten:', { message, sessionId: clientSessionId });
    
    const sessionId = clientSessionId || uuidv4();
    let chatHistory = await ChatHistory.findOne({ sessionId });
    
    if (!chatHistory) {
      chatHistory = new ChatHistory({
        userId: userId || null,
        sessionId,
        messages: []
      });
    }
    
    chatHistory.messages.push({ 
      role: 'user', 
      content: message,
      timestamp: new Date()
    });

    // Konversationsverlauf für Ollama aufbereiten
    const conversationHistory = chatHistory.messages
      .slice(-4)
      .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n');

    // 🔥 OLLAMA KONFIGURATION aus .env
    const OLLAMA_API_URL = `${process.env.OLLAMA_HOST}/api/generate` || 'http://localhost:11434/api/generate';
    const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.1:latest';

    let gameRecommendations: GameRecommendation[] = [];
    
    // 🔥 EINFACHE NACHRICHTEN-ERKENNUNG MIT FALLBACKS
    const isGreeting = message.toLowerCase().match(/^(hallo|hi|hey|guten tag|servus|moin)$/);
    
    // 🔥 ERWEITERTE Spielerkennung mit allen Genres
    const gameKeywords = [
      'spiel', 'game', 'spielen', 'gaming', 'titel', 'empfehlung', 'empfehlen', 'suche', 'finde', 'zeig',
      // Alle Genres
      'action', 'adventure', 'rpg', 'strategy', 'sports', 'racing', 'simulation', 'horror', 'puzzle', 
      'platformer', 'fighting', 'shooter', 'arcade', 'massively multiplayer', 'educational', 'card', 
      'family', 'board games', 'casual', 'indie',
      // Deutsche Begriffe
      'abenteuer', 'rollenspiel', 'strategie', 'sport', 'rennen', 'horror', 'plattformer', 'kampfspiel',
      'kartenspiel', 'familienspiel', 'brettspiel', 'lernspiel',
      // Spezielle Spielnamen
      'mario', 'zelda', 'minecraft', 'fifa', 'call of duty', 'cod', 'witcher', 'halo', 'gta', 'pokemon',
      'fortnite', 'cyberpunk', 'god of war', 'sonic'
    ];
    const isGameRelated = gameKeywords.some(keyword => 
      message.toLowerCase().includes(keyword.toLowerCase())
    );
    
    // Einfache Höflichkeits-Erkennung
    const politenessWords = ['danke', 'bitte', 'entschuldigung', 'sorry', 'tschüss', 'auf wiedersehen'];
    const isPolite = politenessWords.some(word => 
      message.toLowerCase().includes(word.toLowerCase())
    );
    
    // Einfache Casual-Talk-Erkennung
    const casualWords = ['wie geht', 'wie läuft', 'alles klar', 'was machst du', 'was ist los'];
    const isCasualTalk = casualWords.some(word => 
      message.toLowerCase().includes(word.toLowerCase())
    );
    
    // Enhanced Query für Spielsuche
    let enhancedQuery = message;
    
    console.log('🔍 Nachricht analysiert:', { isGreeting, isGameRelated, isPolite, isCasualTalk });

    // Spezielle Behandlung für verschiedene Nachrichtentypen
    if (isGreeting) {
      res.json({
        aiResponse: "Hallo! 🎮 Erzähl mir von deinen Spielevorlieben! Welches Genre, Budget oder Plattform? 💰",
        games: undefined,
        nextPrompt: currentPrompt?.nextPrompt ? 
          await ChatPrompt.findOne({ type: currentPrompt.nextPrompt }) : null,
        sessionId
      });
      return;
    }
    
    // 🔥 NEUE CASUAL CONVERSATION BEHANDLUNG
    if (isCasualTalk && !isGameRelated) {
      console.log('💬 Casual Conversation erkannt, leite zu Gaming über:', message);
      
      // Einfache Antwort für Casual Talk
      const casualResponses = [
        "Hallo! Mir geht's gut, danke! 🎮 Lass uns über Spiele reden - welche magst du denn?",
        "Alles bestens! 😊 Ich helfe gerne bei der Spielesuche. Was für Spiele suchst du?",
        "Danke der Nachfrage! 🎯 Ich bin hier, um dir tolle Spiele zu empfehlen. Welches Genre interessiert dich?"
      ];
      
      const randomResponse = casualResponses[Math.floor(Math.random() * casualResponses.length)];

      // Zur Historie hinzufügen
      chatHistory.messages.push({
        role: 'assistant',
        content: randomResponse,
        timestamp: new Date()
      });
      await chatHistory.save();

      res.json({
        aiResponse: randomResponse,
        games: undefined,
        nextPrompt: null,
        sessionId
      });
      return;
    }

    // Nur bei echten Spielanfragen Spielsuche starten
    if (isGameRelated && !isPolite) {
      console.log('🎯 Starte Spielsuche für Anfrage:', enhancedQuery);
      
      try {
        // 1. Versuche Vektor-Suche mit ChromaDB
        const maxPrice = extractPrice(message);
        const similarIds = await chromaService.querySimilar(enhancedQuery, 5, maxPrice);
        
        if (similarIds.length > 0) {
          const vektorSpiele = await Spiel.find({ 
            _id: { $in: similarIds },
            ...(maxPrice ? { price: { $lte: maxPrice } } : {})
          })
            .select('name description background_image rating genres price')
            .lean();

          gameRecommendations = similarIds
            .map(id => vektorSpiele.find(s => s._id.toString() === id))
            .filter(Boolean) as GameRecommendation[];
            
          console.log('✅ Vektor-Suche Treffer:', gameRecommendations.map(g => g.name));
        }
        
        // 🔥 BEI GENRE-SUCHEN: Nur ChromaDB verwenden für strenge Filterung
        const isGenreSearch = message.toLowerCase().includes('spiele') || 
                             message.toLowerCase().includes('games') ||
                             message.toLowerCase().includes('genre');
                             
        if (!isGenreSearch && gameRecommendations.length < 3) {
          // Nur bei allgemeinen Suchen (nicht Genre-spezifisch) zusätzliche MongoDB-Suche
          const genres = await extractGenres(message);
          if (genres.length > 0) {
            console.log('🔍 Ergänze mit MongoDB-Genre-Suche (keine spezifische Genre-Anfrage)');
            
            const genreSpiele = await Spiel.find({
              'genres.name': { $in: genres },
              _id: { $nin: similarIds },
              ...(maxPrice ? { price: { $lte: maxPrice } } : {})
            })
            .sort({ rating: -1 })
            .limit(2)
            .select('name description background_image rating genres price')
            .lean();
            
            gameRecommendations = [...gameRecommendations, ...genreSpiele];
            console.log('✅ Ergänzt durch MongoDB-Genre-Suche:', genreSpiele.map(g => g.name));
          }
        } else if (isGenreSearch) {
          console.log('🎯 Genre-spezifische Suche erkannt - verwende nur ChromaDB für strenge Filterung');
        }
      } catch (error) {
        console.error('❌ Fehler bei der Spielsuche:', error);
        // Fallback: Beliebte Spiele als Backup
        try {
          const fallbackSpiele = await Spiel.find({})
            .sort({ rating: -1 })
            .limit(3)
            .select('name description background_image rating genres price')
            .lean();
            
          gameRecommendations = fallbackSpiele;
          console.log('🔄 Fallback-Spiele verwendet:', gameRecommendations.map(g => g.name));
        } catch (fallbackError) {
          console.error('❌ Auch Fallback-Suche fehlgeschlagen:', fallbackError);
        }
      }
    } else if (isPolite) {
      console.log('💬 Höfliche Phrase erkannt, keine Spielsuche:', message);
    }

    // Einfache Antwort generieren
    let aiResponse = '';
    
    if (gameRecommendations.length > 0) {
      // Antwort mit Spielempfehlungen
      const gameList = gameRecommendations.slice(0, 3).map(g => `${g.name} für ${g.price}€`).join(', ');
      aiResponse = `Hier sind perfekte Spiele für dich: ${gameList}! 🎮 Welches interessiert dich am meisten?`;
    } else {
      // Fallback-Antworten ohne Spiele
      const fallbackResponses = [
        "Entschuldigung, ich konnte keine passenden Spiele finden. Kannst du mir mehr über deine Vorlieben erzählen? 🤔",
        "Lass uns spezifischer werden! Welches Genre magst du? Action, RPG, Puzzle? 🎯",
        "Ich helfe gerne bei der Spielesuche! Hast du ein bestimmtes Budget oder eine Plattform im Sinn? 💰"
      ];
      aiResponse = fallbackResponses[Math.floor(Math.random() * fallbackResponses.length)];
    }

    // Antwort zur Historie hinzufügen
    chatHistory.messages.push({
      role: 'assistant',
      content: aiResponse,
      timestamp: new Date()
    });

    // Historie speichern
    await chatHistory.save();

    // Antwort mit Spielempfehlungen
    res.json({
      aiResponse,
      games: gameRecommendations.length > 0 ? gameRecommendations : undefined,
      nextPrompt: null,
      sessionId
    });

  } catch (error) {
    logger.error('Fehler bei der Chat-Verarbeitung:', error);
    
    // Fallback-Antwort für Fehler
    const errorResponse = "Entschuldigung, es gab einen technischen Fehler. Versuche es bitte nochmal! 🔧";
    
    try {
      // Versuche zumindest die Fehlernachricht zu speichern
      const sessionId = req.body.sessionId || uuidv4();
      let chatHistory = await ChatHistory.findOne({ sessionId });
      
      if (!chatHistory) {
        chatHistory = new ChatHistory({
          userId: req.session?.userId || null,
          sessionId,
          messages: []
        });
      }
      
      chatHistory.messages.push({
        role: 'assistant',
        content: errorResponse,
        timestamp: new Date()
      });
      
      await chatHistory.save();
      
      res.json({
        aiResponse: errorResponse,
        games: undefined,
        nextPrompt: null,
        sessionId
      });
    } catch (saveError) {
      logger.error('Fehler beim Speichern der Fehlernachricht:', saveError);
      res.status(500).json({ 
        error: 'Interner Server-Fehler',
        message: errorResponse
      });
    }
  }
}) as RequestHandler);

// 🔥 ERWEITERTE Genre-Extraktion mit korrektem Mapping (identisch zu chat.ts)
async function extractGenres(message: string): Promise<string[]> {
  const allGenres = await Genre.find().lean();
  const normalizedMessage = message.toLowerCase();
  
  const foundGenres: string[] = [];
  
  // 🎯 DIREKTE GENRE-MAPPINGS für häufige Begriffe
  const directMappings: { [key: string]: string } = {
    'indie': 'Indie',
    'brettspiel': 'Board Games',
    'board games': 'Board Games',
    'brettspiele': 'Board Games',
    'family': 'Family',
    'familie': 'Family',
    'familienspiel': 'Family',
    'card': 'Card',
    'karten': 'Card',
    'kartenspiel': 'Card',
    'educational': 'Educational',
    'lern': 'Educational',
    'lernspiel': 'Educational',
    'casual': 'Casual',
    'entspannt': 'Casual',
    'arcade': 'Arcade',
    'retro': 'Arcade',
    'mmo': 'Massively Multiplayer',
    'massively': 'Massively Multiplayer',
    'multiplayer': 'Massively Multiplayer',
    'shooter': 'Shooter',
    'fighting': 'Fighting',
    'kampf': 'Fighting',
    'kampfspiel': 'Fighting',
    'platformer': 'Platformer',
    'plattform': 'Platformer',
    'jump': 'Platformer',
    'horror': 'Horror',
    'grusel': 'Horror',
    'simulation': 'Simulation',
    'sim': 'Simulation',
    'racing': 'Racing',
    'rennen': 'Racing',
    'auto': 'Racing',
    'sports': 'Sports',
    'sport': 'Sports',
    'fußball': 'Sports',
    'strategy': 'Strategy',
    'strategie': 'Strategy',
    'taktik': 'Strategy',
    'puzzle': 'Puzzle',
    'rätsel': 'Puzzle',
    'rpg': 'RPG',
    'rollenspiel': 'RPG',
    'adventure': 'Adventure',
    'abenteuer': 'Adventure',
    'action': 'Action'
  };
  
  // 1. Prüfe direkte Mappings zuerst
  for (const [term, genreName] of Object.entries(directMappings)) {
    if (new RegExp(`\\b${term}\\b`, 'i').test(normalizedMessage)) {
      foundGenres.push(genreName);
      console.log(`🎮 Direktes Mapping: "${term}" → "${genreName}"`);
    }
  }
  
  // 2. Prüfe Datenbank-Genres als Fallback
  for (const genre of allGenres) {
    const searchTerms = [
      genre.name.toLowerCase(),
      genre.germanName?.toLowerCase(),
      ...genre.aliases
    ].filter(Boolean);
    
    if (searchTerms.some(term => 
      new RegExp(`\\b${term}\\b`, 'i').test(normalizedMessage)
    )) {
      foundGenres.push(genre.name);
      console.log(`🎮 DB-Genre gefunden: ${genre.name} (via ${genre.germanName})`);
    }
  }
  
  return [...new Set(foundGenres)];
}

function extractPrice(message: string): number | undefined {
  const priceMatch = message.match(/(\d+)\s*(dollar|euro|€|\$)/i);
  return priceMatch ? parseInt(priceMatch[1]) : undefined;
}

export { chatPopupRouter }; 