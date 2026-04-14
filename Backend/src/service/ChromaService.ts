import { ChromaClient } from 'chromadb';
import { ISpiel } from '../model/SpielModel';

class ChromaService {
  private client: ChromaClient;
  private collectionPromise: ReturnType<ChromaClient['getOrCreateCollection']> | null = null;

  constructor() {
    // Standard HTTP Client - erwartet Server auf localhost:8000
    this.client = new ChromaClient();

    // Lazy connect - don't crash the server if ChromaDB isn't running
    this.collectionPromise = this.client.getOrCreateCollection({
      name: 'spiele',
    }).catch(err => {
      console.warn('⚠️  ChromaDB nicht erreichbar – Chatbot-Suche deaktiviert. Starte ChromaDB mit: docker run -d --name gamecompass-chroma -p 8000:8000 ghcr.io/chroma-core/chroma:latest');
      return null as any;
    });
  }

  private async getCollection() {
    const collection = await this.collectionPromise;
    if (!collection) throw new Error('ChromaDB is not available');
    return collection;
  }

  /** Games in den Vektor-Store upserten */
  async upsertGames(games: ISpiel[]): Promise<void> {
    const collection = await this.getCollection();
    await collection.upsert({
      ids: games.map(g => g._id!.toString()),
      documents: games.map(g => {
        // 🎯 OPTIMIERTE DOKUMENTENERSTELLUNG für bessere Suche
        const gameName = g.name.toLowerCase();
        const keywords = [];
        
        // Spezifische Schlüsselwörter für beliebte Spielserien
        if (gameName.includes('halo')) {
          keywords.push('halo master chief cortana covenant unsc spartan sci-fi shooter fps microsoft xbox');
        }
        if (gameName.includes('mario')) {
          keywords.push('mario luigi peach bowser mushroom nintendo platformer jump super');
        }
        if (gameName.includes('zelda')) {
          keywords.push('zelda link hyrule triforce nintendo adventure rpg fantasy');
        }
        if (gameName.includes('call of duty') || gameName.includes('cod')) {
          keywords.push('call of duty cod warfare modern warzone shooter fps military');
        }
        if (gameName.includes('fifa')) {
          keywords.push('fifa football soccer ea sports ball stadium team');
        }
        
        // 🔥 ERWEITERTE GENRE-TIPPFEHLER-BEHANDLUNG
        const genreVariations: string[] = [];
        g.genres.forEach(genre => {
          genreVariations.push(genre.name); // Original Genre
          const genreName = genre.name.toLowerCase();
          
          // 🎯 GENRE-TIPPFEHLER-MAPPINGS
          if (genreName.includes('indie')) {
            genreVariations.push('indi', 'indy', 'independend', 'independent');
          }
          if (genreName.includes('action')) {
            genreVariations.push('aktion', 'akton', 'actoin', 'acion');
          }
          if (genreName.includes('adventure')) {
            genreVariations.push('abenteuer', 'adventur', 'adventuere', 'advennture');
          }
          if (genreName.includes('rpg')) {
            genreVariations.push('rollenspiel', 'role playing', 'role-playing', 'rollespiel', 'rollen spiel');
          }
          if (genreName.includes('strategy')) {
            genreVariations.push('strategie', 'taktik', 'strategey', 'strategei');
          }
          if (genreName.includes('puzzle')) {
            genreVariations.push('rätsel', 'räzel', 'puzzel', 'puzle', 'ratsel');
          }
          if (genreName.includes('sports')) {
            genreVariations.push('sport', 'spoert', 'sporst', 'athletic');
          }
          if (genreName.includes('racing')) {
            genreVariations.push('rennen', 'renen', 'auto', 'fahren', 'driving', 'raceing');
          }
          if (genreName.includes('horror')) {
            genreVariations.push('grusel', 'scary', 'angst', 'horro', 'horrer');
          }
          if (genreName.includes('fighting')) {
            genreVariations.push('kampf', 'kämpfen', 'boxing', 'martial arts', 'figting');
          }
          if (genreName.includes('simulation')) {
            genreVariations.push('sim', 'simulator', 'simulieren', 'simulaton');
          }
          if (genreName.includes('platformer')) {
            genreVariations.push('plattform', 'platform', 'jump', 'jump and run', 'plattformer');
          }
          if (genreName.includes('arcade')) {
            genreVariations.push('retro', 'classic', 'oldschool', 'old school', 'arcad', 'arkade');
          }
          if (genreName.includes('casual')) {
            genreVariations.push('entspannt', 'easy', 'einfach', 'relaxed', 'casuel', 'causal');
          }
          if (genreName.includes('family')) {
            genreVariations.push('familie', 'kinder', 'kids', 'children', 'familiy');
          }
          if (genreName.includes('educational')) {
            genreVariations.push('lernspiel', 'lernen', 'educatonal', 'learning');
          }
          if (genreName.includes('shooter')) {
            genreVariations.push('schießen', 'shoot', 'fps', 'shooting', 'shootr', 'shuter');
          }
          if (genreName.includes('card')) {
            genreVariations.push('kartenspiel', 'karten', 'cards', 'trading card');
          }
          if (genreName.includes('board')) {
            genreVariations.push('brettspiel', 'brett', 'tabletop', 'board game', 'borad');
          }
          if (genreName.includes('massively') || genreName.includes('multiplayer')) {
            genreVariations.push('mmo', 'massively multiplayer', 'online multiplayer', 'mmorpg', 'multiplyer');
          }
        });

        return `
          SPIELNAME: ${g.name} ${g.name} ${g.name}
          SERIE: ${g.name.split(' ')[0]} ${g.name.split(' ')[1] || ''}
          GENRES: ${g.genres.map(genre => genre.name).join(' ')}
          GENRE_VARIATIONEN: ${genreVariations.join(' ')}
          ENTWICKLER: ${g.developer || ''}
          BESCHREIBUNG: ${g.description || ''}
          SCHLÜSSELWÖRTER: ${keywords.join(' ')}
          PREIS: ${g.price} Euro
          PLATTFORMEN: ${g.platforms.join(' ')}
        `.trim();
      }),
      metadatas: games.map(g => ({
        name: g.name,
        price: g.price,
        rating: g.rating,
        genres: g.genres.map(gn => gn.name).join(', '),
        genreList: g.genres.map(gn => gn.name).join('|'),
        developer: g.developer || '',
        platforms: g.platforms.join(', ')
      }) as Record<string, string | number | boolean>),
    });
  }

  /** Ähnliche Spiele mit verbesserter Semantik */
  async querySimilar(text: string, nResults = 3, maxPrice?: number): Promise<string[]> {
    const collection = await this.getCollection();
    
    // 🔥 ERWEITERTE TIPPFEHLER-KORREKTUR UND SYNONYME
    let correctedText = text.toLowerCase()
      .replace(/\bindi\b/g, 'indie independent')
      .replace(/\bindy\b/g, 'indie independent')
      .replace(/maripo/g, 'mario')
      .replace(/schwiumm/g, 'schwimmen swimming water')
      .replace(/puzzel/g, 'puzzle')
      .replace(/räzel/g, 'rätsel puzzle')
      .replace(/aktion/g, 'action')
      .replace(/akton/g, 'action')
      .replace(/actoin/g, 'action')
      .replace(/strategie/g, 'strategy')
      .replace(/strategey/g, 'strategy')
      .replace(/taktik/g, 'strategy tactical')
      .replace(/rollenspiel/g, 'rpg role playing')
      .replace(/kämpfen/g, 'fighting combat action')
      .replace(/bauen/g, 'building construction sandbox')
      .replace(/fahren/g, 'driving racing cars')
      .replace(/fliegen/g, 'flying flight pilot')
      .replace(/kochen/g, 'cooking chef restaurant')
      .replace(/angeln/g, 'fishing')
      .replace(/boxen/g, 'boxing fighting')
      .replace(/golf/g, 'golf sports')
      .replace(/tennis/g, 'tennis sports')
      .replace(/basketball/g, 'basketball sports')
      .replace(/schwimmen/g, 'swimming water diving underwater')
      .replace(/musik/g, 'music rhythm guitar piano')
      .replace(/tanzen/g, 'dancing rhythm music');
    
    // 🎯 SPEZIFISCHE SPIELNAMEN-ERKENNUNG mit Keywords
    const gameSpecificKeywords = [];
    
    if (text.toLowerCase().includes('halo')) {
      gameSpecificKeywords.push('halo master chief cortana covenant unsc spartan sci-fi shooter fps microsoft xbox');
    }
    if (text.toLowerCase().includes('mario')) {
      gameSpecificKeywords.push('super mario nintendo platformer jump run mushroom luigi peach bowser');
    }
    if (text.toLowerCase().includes('zelda')) {
      gameSpecificKeywords.push('legend of zelda nintendo adventure hyrule link triforce ganon');
    }
    if (text.toLowerCase().includes('call of duty') || text.toLowerCase().includes('cod')) {
      gameSpecificKeywords.push('call of duty cod warfare modern warzone shooter fps military activision');
    }
    if (text.toLowerCase().includes('fifa')) {
      gameSpecificKeywords.push('fifa football soccer ea sports ball stadium team league');
    }
    if (text.toLowerCase().includes('minecraft')) {
      gameSpecificKeywords.push('minecraft sandbox building survival crafting steve notch mojang');
    }
    if (text.toLowerCase().includes('gta') || text.toLowerCase().includes('grand theft auto')) {
      gameSpecificKeywords.push('grand theft auto gta rockstar crime city vice san andreas');
    }
    // NEU: The Witcher Serie
    if (text.toLowerCase().includes('witcher')) {
      gameSpecificKeywords.push('the witcher geralt rivia cd projekt red fantasy rpg monster hunter');
    }
    
    // 🎮 GENRE-SPEZIFISCHE SUCHE
    const isGenreSearch = text.toLowerCase().includes('spiele') || 
                         text.toLowerCase().includes('games') ||
                         text.toLowerCase().includes('genre');
    
    let genreFilter = '';
    if (isGenreSearch) {
      if (text.toLowerCase().includes('adventure')) {
        genreFilter = 'GENRES: adventure exploration quest story narrative';
      } else if (text.toLowerCase().includes('action')) {
        genreFilter = 'GENRES: action combat fighting shooter fast-paced';
      } else if (text.toLowerCase().includes('rpg') || text.toLowerCase().includes('rollenspiel')) {
        genreFilter = 'GENRES: rpg role playing character development fantasy';
      } else if (text.toLowerCase().includes('sport')) {
        genreFilter = 'GENRES: sports simulation team competition realistic';
      } else if (text.toLowerCase().includes('strateg')) {
        genreFilter = 'GENRES: strategy tactical planning management';
      } else if (text.toLowerCase().includes('puzzle')) {
        genreFilter = 'GENRES: puzzle logic brain thinking problem solving';
      } else if (text.toLowerCase().includes('simulation')) {
        genreFilter = 'GENRES: simulation realistic management building';
      } else if (text.toLowerCase().includes('racing') || text.toLowerCase().includes('renn')) {
        genreFilter = 'GENRES: racing driving cars speed tracks';
      }
    }
    
    // Verstärke spezifische Spielnamen und Genre-Relevanz
    const enhancedQuery = `
      SPIELNAME: ${text} ${correctedText}
      SCHLÜSSELWÖRTER: ${gameSpecificKeywords.join(' ')}
      ${genreFilter}
      ${text.includes('action') && !isGenreSearch ? 'GENRES: action combat fighting shooter adventure' : ''}
      ${text.includes('puzzle') && !isGenreSearch ? 'GENRES: puzzle logic brain thinking strategy' : ''}
      ${text.includes('rpg') && !isGenreSearch ? 'GENRES: rpg role playing fantasy adventure' : ''}
      ${text.includes('sport') && !isGenreSearch ? 'GENRES: sports simulation team competition' : ''}
      ${maxPrice ? `PREIS: unter ${maxPrice} Euro` : ''}
    `.trim();
    
    console.log('🔍 Original:', text);
    console.log('🔧 Korrigiert:', correctedText);
    console.log('🎯 Spezifische Keywords:', gameSpecificKeywords.join(' '));
    console.log('🎮 Genre-Suche:', isGenreSearch ? 'JA' : 'NEIN');
    console.log('🏷️ Genre-Filter:', genreFilter);
    console.log('🚀 Erweitert:', enhancedQuery);
    
    const queryParams: any = { 
      queryTexts: [enhancedQuery],
      nResults: nResults * 4  // Noch mehr Ergebnisse für besseres Filtering
    };
    
    if (maxPrice) {
      queryParams.where = { 
        price: { $lte: maxPrice }
      };
    }
    
    const res = await collection.query(queryParams);
    
    // Erweitertes Logging
    console.log('🔍 Suchanfrage:', text);
    console.log('💰 Max Preis:', maxPrice);
    console.log('📊 Gefundene Ähnlichkeiten:', res.distances?.[0]);
    console.log('🎯 Spiel-IDs:', res.ids?.[0]);
    
    const ids = res.ids?.[0] as string[] ?? [];
    const distances = res.distances?.[0] as number[] ?? [];
    const metadatas = res.metadatas?.[0] as any[] ?? [];
    
    // Kombiniere und filtere Ergebnisse
    const results = ids
      .map((id, index) => ({
        id,
        distance: distances[index],
        metadata: metadatas[index]
      }))
      .filter(result => {
        // 1. Preis-Filter
        if (maxPrice && result.metadata.price > maxPrice) return false;
        
        // 2. 🎯 INTELLIGENTE SPIEL-SPEZIFISCHE FILTERUNG
        const searchLower = text.toLowerCase();
        const gameName = result.metadata.name.toLowerCase();
        const gameGenres = result.metadata.genres.toLowerCase();
        
        // 🎮 SPEZIFISCHE SPIELSERIEN: Nur diese Spiele zeigen
        if (searchLower.includes('witcher')) {
          return gameName.includes('witcher');
        }
        if (searchLower.includes('halo')) {
          return gameName.includes('halo');
        }
        if (searchLower.includes('mario')) {
          return gameName.includes('mario');
        }
        if (searchLower.includes('zelda')) {
          return gameName.includes('zelda');
        }
        if (searchLower.includes('call of duty') || searchLower.includes('cod')) {
          return gameName.includes('call of duty') || gameName.includes('cod');
        }
        if (searchLower.includes('fifa')) {
          return gameName.includes('fifa');
        }
        if (searchLower.includes('gta') || searchLower.includes('grand theft auto')) {
          return gameName.includes('grand theft auto') || gameName.includes('gta');
        }
        
        // 🏷️ STRENGE GENRE-FILTERUNG: Nur Spiele aus dem gewünschten Genre
        if (isGenreSearch) {
          // 🎯 DIREKTE GENRE-MAPPINGS (deutsch → englisch)
          const genreMappings: { [key: string]: string[] } = {
            'adventure': ['Adventure'],
            'abenteuer': ['Adventure'],
            'action': ['Action'],
            'shooter': ['Shooter'],
            'rpg': ['RPG'],
            'rollenspiel': ['RPG'],
            'sport': ['Sports'],
            'strateg': ['Strategy'],
            'strategy': ['Strategy'],
            'taktik': ['Strategy'],
            'puzzle': ['Puzzle'],
            'rätsel': ['Puzzle'],
            'simulation': ['Simulation'],
            'sim': ['Simulation'],
            'racing': ['Racing'],
            'renn': ['Racing'],
            'auto': ['Racing'],
            'fighting': ['Fighting'],
            'kampf': ['Fighting'],
            'kampfspiel': ['Fighting'],
            'platformer': ['Platformer'],
            'plattform': ['Platformer'],
            'jump': ['Platformer'],
            'horror': ['Horror'],
            'grusel': ['Horror'],
            'arcade': ['Arcade'],
            'retro': ['Arcade'],
            'casual': ['Casual'],
            'entspannt': ['Casual'],
            'indie': ['Indie'],
            'educational': ['Educational'],
            'lern': ['Educational'],
            'lernspiel': ['Educational'],
            'card': ['Card'],
            'karten': ['Card'],
            'kartenspiel': ['Card'],
            'family': ['Family'],
            'familie': ['Family'],
            'familienspiel': ['Family'],
            'board': ['Board Games'],
            'brett': ['Board Games'],
            'brettspiel': ['Board Games'],
            'massively': ['Massively Multiplayer'],
            'mmo': ['Massively Multiplayer'],
            'multiplayer': ['Massively Multiplayer']
          };
          
          // Prüfe alle Mappings
          for (const [searchTerm, targetGenres] of Object.entries(genreMappings)) {
            if (searchLower.includes(searchTerm)) {
              return targetGenres.some(targetGenre => 
                gameGenres.toLowerCase().includes(targetGenre.toLowerCase())
              );
            }
          }
        }
        
        // 3. BEI GENRE-SUCHEN: Sehr strenge Filterung - NUR bei niedrigster Distanz
        if (isGenreSearch) {
          return result.distance < 0.95; // Sehr streng für Genre-Suchen
        }
        
        // 4. ALLGEMEINE SUCHE: Exact-Match-Spiele immer durchlassen
        const exactMatch = gameName.includes(searchLower) || searchLower.includes(gameName.split(' ')[0]);
        if (exactMatch) return true;
        
        // 5. Für andere Spiele: Nur sehr ähnliche Ergebnisse (niedrige Distanz)
        return result.distance < 1.0;
      });
    
    // 🎯 ULTRA-VERBESSERTE SORTIERUNG mit Exact-Match-Priorität
    results.sort((a, b) => {
      const searchLower = text.toLowerCase();
      const aName = a.metadata.name.toLowerCase();
      const bName = b.metadata.name.toLowerCase();
      const aGenres = a.metadata.genres.toLowerCase();
      const bGenres = b.metadata.genres.toLowerCase();
      
      // 1. HÖCHSTE PRIORITÄT: Exakte Namensübereinstimmung
      const aExactMatch = aName.includes(searchLower) || searchLower.includes(aName.split(' ')[0]);
      const bExactMatch = bName.includes(searchLower) || searchLower.includes(bName.split(' ')[0]);
      
      if (aExactMatch && !bExactMatch) return -1;
      if (!aExactMatch && bExactMatch) return 1;
      
      // 2. SPEZIFISCHE SPIELSERIEN-MATCHES
      const aSeriesMatch = 
        (searchLower.includes('halo') && aName.includes('halo')) ||
        (searchLower.includes('mario') && aName.includes('mario')) ||
        (searchLower.includes('zelda') && aName.includes('zelda')) ||
        (searchLower.includes('witcher') && aName.includes('witcher')) ||
        (searchLower.includes('call of duty') && aName.includes('call of duty')) ||
        (searchLower.includes('cod') && aName.includes('call of duty')) ||
        (searchLower.includes('fifa') && aName.includes('fifa')) ||
        (searchLower.includes('gta') && aName.includes('grand theft auto'));
      
      const bSeriesMatch = 
        (searchLower.includes('halo') && bName.includes('halo')) ||
        (searchLower.includes('mario') && bName.includes('mario')) ||
        (searchLower.includes('zelda') && bName.includes('zelda')) ||
        (searchLower.includes('witcher') && bName.includes('witcher')) ||
        (searchLower.includes('call of duty') && bName.includes('call of duty')) ||
        (searchLower.includes('cod') && bName.includes('call of duty')) ||
        (searchLower.includes('fifa') && bName.includes('fifa')) ||
        (searchLower.includes('gta') && bName.includes('grand theft auto'));
      
      if (aSeriesMatch && !bSeriesMatch) return -1;
      if (!aSeriesMatch && bSeriesMatch) return 1;
      
      // 3. GENRE-MATCH-PRIORITÄT für Genre-Suchen
      if (isGenreSearch) {
        let aGenreMatch = false;
        let bGenreMatch = false;
        
        // 🎯 KORREKTE GENRE-ERKENNUNG für Sortierung (deutsch → englisch)
        const sortingGenreMappings: { [key: string]: string[] } = {
          'adventure': ['Adventure'],
          'abenteuer': ['Adventure'],
          'action': ['Action'],
          'shooter': ['Shooter'],
          'rpg': ['RPG'],
          'rollenspiel': ['RPG'],
          'sport': ['Sports'],
          'strateg': ['Strategy'],
          'strategy': ['Strategy'],
          'puzzle': ['Puzzle'],
          'rätsel': ['Puzzle'],
          'horror': ['Horror'],
          'grusel': ['Horror'],
          'racing': ['Racing'],
          'renn': ['Racing'],
          'fighting': ['Fighting'],
          'kampf': ['Fighting'],
          'simulation': ['Simulation'],
          'sim': ['Simulation'],
          'indie': ['Indie'],
          'casual': ['Casual'],
          'arcade': ['Arcade'],
          'family': ['Family'],
          'familie': ['Family'],
          'board': ['Board Games'],
          'brett': ['Board Games'],
          'brettspiel': ['Board Games']
        };
        
        // Finde das passende Genre für Sortierung
        for (const [searchTerm, targetGenres] of Object.entries(sortingGenreMappings)) {
          if (searchLower.includes(searchTerm)) {
            aGenreMatch = targetGenres.some(targetGenre => 
              aGenres.toLowerCase().includes(targetGenre.toLowerCase())
            );
            bGenreMatch = targetGenres.some(targetGenre => 
              bGenres.toLowerCase().includes(targetGenre.toLowerCase())
            );
            break;
          }
        }
        
        if (aGenreMatch && !bGenreMatch) return -1;
        if (!aGenreMatch && bGenreMatch) return 1;
      }
      
      // 4. DISTANZ-BEWERTUNG (niedrigere Distanz = ähnlicher)
      const distanceDiff = a.distance - b.distance;
      if (Math.abs(distanceDiff) > 0.1) { // Nur signifikante Unterschiede
        return distanceDiff;
      }
      
      // 5. BEWERTUNG als Tiebreaker
      return b.metadata.rating - a.metadata.rating;
    });
    
    // 🔍 DETAILLIERTES DEBUG-LOGGING
    console.log(`\n🎯 SUCHERGEBNISSE für "${text}":`);
    console.log(`📊 Gefundene Ergebnisse vor Filterung: ${ids.length}`);
    console.log(`🔍 Ergebnisse nach intelligenter Filterung: ${results.length}`);
    
    results.forEach((result, index) => {
      const searchLower = text.toLowerCase();
      const gameName = result.metadata.name.toLowerCase();
      const gameGenres = result.metadata.genres.toLowerCase();
      const exactMatch = gameName.includes(searchLower) || searchLower.includes(gameName.split(' ')[0]);
      const seriesMatch = 
        (searchLower.includes('halo') && gameName.includes('halo')) ||
        (searchLower.includes('mario') && gameName.includes('mario')) ||
        (searchLower.includes('zelda') && gameName.includes('zelda')) ||
        (searchLower.includes('witcher') && gameName.includes('witcher'));
      
      console.log(`\n🎮 Spiel ${index + 1}: ${result.metadata.name}`);
      console.log(`   📍 Distanz: ${result.distance.toFixed(3)} (${result.distance < 0.5 ? 'SEHR ÄHNLICH' : result.distance < 1.0 ? 'ÄHNLICH' : 'WENIGER ÄHNLICH'})`);
      console.log(`   🎯 Exact Match: ${exactMatch ? '✅' : '❌'}`);
      console.log(`   🎮 Series Match: ${seriesMatch ? '✅' : '❌'}`);
      console.log(`   🏷️ Genres: ${result.metadata.genres}`);
      console.log(`   💰 Preis: ${result.metadata.price}€`);
      console.log(`   ⭐ Rating: ${result.metadata.rating}`);
    });
    
    const finalResults = results.slice(0, nResults);
    console.log(`\n✅ FINALE ERGEBNISSE (Top ${nResults}):`);
    finalResults.forEach((result, index) => {
      console.log(`   ${index + 1}. ${result.metadata.name} (Distanz: ${result.distance.toFixed(3)})`);
    });
    
    return finalResults.map(r => r.id);
  }
}

export default new ChromaService(); 