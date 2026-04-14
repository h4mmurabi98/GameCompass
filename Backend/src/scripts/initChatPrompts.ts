import mongoose from 'mongoose';
import { ChatPrompt } from '../model/ChatPromptModel';
import { logger } from '../logger';

const initChatPrompts = async () => {
  try {
    // Verbinde zur MongoDB
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/gamecompass');
    logger.info('📡 Mit MongoDB verbunden');

    // Lösche alle existierenden ChatPrompts
    await ChatPrompt.deleteMany({});
    logger.info('🗑️ Alte ChatPrompts gelöscht');

    // Erstelle neue ChatPrompts
    const prompts = [
      {
        type: 'initial',
        question: 'Hallo! Ich bin dein Gaming-Berater. Erzähl mir von deinen Spielevorlieben!',
        responseType: 'simple',
        nextPrompt: 'genre',
        rules: [],
        examples: []
      },
      {
        type: 'genre',
        question: 'Welche Spielgenres magst du besonders?',
        responseType: 'genre',
        nextPrompt: 'final',
        rules: [],
        examples: []
      },
      {
        type: 'rules',
        question: 'Gaming-Berater Regeln',
        responseType: 'rules',
        rules: [
          'Sei freundlich und hilfsbereit',
          'Empfehle konkrete Spiele',
          'Frage nach spezifischen Vorlieben',
          'Zeige Preise an',
          'Sei enthusiastisch über Gaming'
        ],
        examples: [
          {
            user: 'Ich suche Action-Spiele',
            assistant: 'Perfekt! Hier sind tolle Action-Spiele für dich!'
          },
          {
            user: 'Was kostet das Spiel?',
            assistant: 'Das Spiel kostet [Preis]€ und ist verfügbar!'
          }
        ]
      },
      {
        type: 'game_detection',
        question: 'Spielerkennung Keywords',
        responseType: 'simple',
        keywords: [
          'spiel', 'game', 'spielen', 'gaming', 'titel', 'empfehlung', 'empfehlen',
          'suche', 'finde', 'zeig', 'action', 'rpg', 'strategy', 'puzzle', 'adventure',
          'mario', 'zelda', 'minecraft', 'fifa', 'fortnite'
        ],
        rules: [],
        examples: []
      },
      {
        type: 'politeness_detection',
        question: 'Höflichkeits-Erkennung',
        responseType: 'simple',
        patterns: [
          'danke', 'bitte', 'entschuldigung', 'sorry', 'tschüss', 'auf wiedersehen'
        ],
        rules: [],
        examples: []
      },
      {
        type: 'casual_conversation',
        question: 'Casual Talk Keywords',
        responseType: 'simple',
        keywords: [
          'wie geht', 'wie läuft', 'alles klar', 'was machst du', 'was ist los',
          'hallo', 'hi', 'hey'
        ],
        rules: [
          'Sei freundlich und leite zu Gaming über',
          'Frage nach Spielevorlieben',
          'Kurze, enthusiastische Antworten'
        ],
        examples: [
          {
            user: 'Wie geht es dir?',
            assistant: 'Mir geht es super! Lass uns über Spiele reden - welche magst du?'
          }
        ]
      }
    ];

    // Speichere alle Prompts
    await ChatPrompt.insertMany(prompts);
    logger.info(`✅ ${prompts.length} ChatPrompts erfolgreich erstellt`);

    // Zeige alle erstellten Prompts
    const createdPrompts = await ChatPrompt.find({});
    logger.info('📋 Erstellte ChatPrompts:');
    createdPrompts.forEach(prompt => {
      logger.info(`  - ${prompt.type}: ${prompt.question.substring(0, 50)}...`);
    });

  } catch (error) {
    logger.error('❌ Fehler beim Initialisieren der ChatPrompts:', error);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    logger.info('🔌 MongoDB-Verbindung geschlossen');
  }
};

// Nur ausführen, wenn direkt aufgerufen
if (require.main === module) {
  initChatPrompts();
}

export { initChatPrompts }; 