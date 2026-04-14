import 'dotenv/config';
import mongoose from 'mongoose';
import { Spiel } from '../src/model/SpielModel';
import chromaService from '../src/service/ChromaService';
import { logger } from '../src/logger';
import process from 'process';

(async () => {
  try {
    // Verbinde zur MongoDB
    await mongoose.connect(process.env.MONGO_URI!);
    logger.info('📡 Mit MongoDB verbunden');
    
    // Lade alle Spiele
    const spiele = await Spiel.find().lean();
    logger.info(`📊 Gefundene Spiele: ${spiele.length}`);
    
    if (spiele.length === 0) {
      logger.warn('⚠️ Keine Spiele in der Datenbank gefunden');
      logger.info('💡 Prüfe die Datenbank mit: npm run debug-db');
      logger.info('💡 Initialisiere die Datenbank mit: npm run init-db');
      return;
    }

    // Zeige einige Beispiele
    logger.info('\n🎮 Beispiel-Spiele:');
    spiele.slice(0, 5).forEach(spiel => {
      logger.info(`   - ${spiel.name} (${spiel.genres?.map(g => g.name).join(', ')})`);
    });

    // Synchronisiere mit ChromaDB (mit verbesserter Tippfehler-Erkennung)
    logger.info('\n🔄 Starte Synchronisation mit ChromaDB...');
    await chromaService.upsertGames(spiele);
    logger.info(`✅ ${spiele.length} Spiele mit verbesserter Tippfehler-Erkennung zu ChromaDB synchronisiert`);

    // Teste die Suche
    logger.info('\n🧪 Teste Suchfunktion:');
    
    const testQueries = ['halo', 'mario', 'the witcher', 'action spiele', 'adventure spiele', 'rpg spiele', 'fifa'];
    
    for (const query of testQueries) {
      try {
        const results = await chromaService.querySimilar(query, 3);
        logger.info(`\n🔍 Suche nach "${query}": ${results.length} Ergebnisse`);
        
        if (results.length > 0) {
          const testSpiele = await Spiel.find({ _id: { $in: results } }).lean();
          testSpiele.forEach((spiel, index) => {
            logger.info(`   ${index + 1}. ${spiel.name}`);
          });
        }
      } catch (error) {
        logger.error(`❌ Fehler bei Suche nach "${query}":`, error);
      }
    }

    logger.info('\n🎉 Synchronisation erfolgreich abgeschlossen!');
    
  } catch (error) {
    logger.error('❌ Fehler beim Synchronisieren:', error);
    
    if (error instanceof Error && error.message.includes('ECONNREFUSED')) {
      logger.error('💡 Lösungsvorschlag: Stelle sicher, dass ChromaDB läuft:');
      logger.error('   pip install chromadb');
      logger.error('   chromadb run --host localhost --port 8000');
    }
  } finally {
    await mongoose.disconnect();
    logger.info('🔌 MongoDB-Verbindung geschlossen');
    process.exit(0);
  }
})();