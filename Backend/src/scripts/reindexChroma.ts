import mongoose from 'mongoose';
import { Spiel } from '../model/SpielModel';
import chromaService from '../service/ChromaService';
import { logger } from '../logger';

const reindexChroma = async () => {
  try {
    // Verbinde zur MongoDB
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/gamecompass');
    logger.info('📡 Mit MongoDB verbunden');

    // Lade alle Spiele
    const spiele = await Spiel.find({}).lean();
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

    // Re-indexiere mit ChromaDB
    logger.info('\n🔄 Starte Re-Indexierung mit ChromaDB...');
    await chromaService.upsertGames(spiele);
    logger.info('✅ ChromaDB Re-Indexierung abgeschlossen');

    // Teste die Suche
    logger.info('\n🧪 Teste Suchfunktion:');
    
    const testQueries = ['halo', 'mario', 'action spiele', 'fifa'];
    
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

    logger.info('\n🎉 Re-Indexierung erfolgreich abgeschlossen!');
    
  } catch (error) {
    logger.error('❌ Fehler beim Re-Indexieren:', error);
    
    if (error instanceof Error && error.message.includes('ECONNREFUSED')) {
      logger.error('💡 Lösungsvorschlag: Stelle sicher, dass ChromaDB läuft:');
      logger.error('   pip install chromadb');
      logger.error('   chromadb run --host localhost --port 8000');
    }
    
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    logger.info('🔌 MongoDB-Verbindung geschlossen');
  }
};

// Nur ausführen, wenn direkt aufgerufen
if (require.main === module) {
  reindexChroma();
}

export { reindexChroma }; 