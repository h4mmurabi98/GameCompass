import mongoose from 'mongoose';
import { Spiel } from '../model/SpielModel';
import { logger } from '../logger';

const debugDB = async () => {
  try {
    // Verbinde zur MongoDB
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/gamecompass';
    await mongoose.connect(mongoUri);
    logger.info('📡 Mit MongoDB verbunden');
    logger.info('🔗 Verbindung:', mongoUri);
    
    // Prüfe die Datenbankverbindung
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Keine Datenbankverbindung vorhanden');
    }
    
    const dbName = db.databaseName;
    logger.info('🗄️ Datenbank-Name:', dbName);
    
    // Zeige alle Collections
    const collections = await db.listCollections().toArray();
    logger.info(`📋 Gefundene Collections (${collections.length}):`);
    collections.forEach(col => {
      logger.info(`   - ${col.name}`);
    });
    
    // Prüfe speziell die 'spiels' Collection
    const spielsCollection = db.collection('spiels');
    const spielsCount = await spielsCollection.countDocuments();
    logger.info(`🎮 Spiele in 'spiels' Collection: ${spielsCount}`);
    
    // Prüfe auch andere mögliche Collection-Namen
    const alternativeNames = ['spiele', 'games', 'Spiel', 'Spiele'];
    for (const name of alternativeNames) {
      try {
        const altCollection = db.collection(name);
        const altCount = await altCollection.countDocuments();
        if (altCount > 0) {
          logger.info(`🔍 Spiele in '${name}' Collection: ${altCount}`);
        }
      } catch (error) {
        // Collection existiert nicht
      }
    }
    
    // Versuche über das Mongoose-Model
    logger.info('\n🔍 MONGOOSE-MODEL-TEST:');
    const spieleViaModel = await Spiel.countDocuments();
    logger.info(`🎮 Spiele via Mongoose Model: ${spieleViaModel}`);
    
    // Zeige die Collection-Namen des Models
    logger.info('📝 Spiel-Model Collection-Name:', Spiel.collection.name);
    logger.info('📝 Spiel-Model Database-Name:', db.databaseName);
    
    // Wenn Spiele vorhanden sind, zeige ein paar Beispiele
    if (spieleViaModel > 0) {
      logger.info('\n🎮 BEISPIEL-SPIELE:');
      const beispielSpiele = await Spiel.find({}).limit(5).lean();
      beispielSpiele.forEach((spiel, index) => {
        logger.info(`   ${index + 1}. ${spiel.name} (${spiel.genres?.map(g => g.name).join(', ')})`);
      });
    } else {
      logger.warn('⚠️ Keine Spiele über Mongoose Model gefunden');
      
      // Prüfe, ob es Daten in der Raw-Collection gibt
      const rawData = await spielsCollection.find({}).limit(3).toArray();
      if (rawData.length > 0) {
        logger.info('\n📊 RAW-COLLECTION-DATEN:');
        rawData.forEach((doc, index) => {
          logger.info(`   ${index + 1}. ${doc.name || 'Kein Name'} (ID: ${doc._id})`);
        });
      }
    }
    
    // Prüfe auch andere wichtige Collections
    logger.info('\n📊 WEITERE COLLECTIONS:');
    const genreCount = await db.collection('genres').countDocuments();
    const userCount = await db.collection('users').countDocuments();
    const offerCount = await db.collection('offers').countDocuments();
    
    logger.info(`   - Genres: ${genreCount}`);
    logger.info(`   - Users: ${userCount}`);
    logger.info(`   - Offers: ${offerCount}`);
    
    // Prüfe auch die Struktur eines Spiels
    if (spieleViaModel > 0) {
      const firstGame = await Spiel.findOne({}).lean();
      if (firstGame) {
        logger.info('\n🔍 STRUKTUR EINES SPIELS:');
        logger.info('   Name:', firstGame.name);
        logger.info('   Genres:', firstGame.genres?.map(g => g.name).join(', '));
        logger.info('   Preis:', firstGame.price);
        logger.info('   Rating:', firstGame.rating);
        logger.info('   Developer:', firstGame.developer);
        logger.info('   Background Image:', firstGame.background_image ? 'Vorhanden' : 'Fehlt');
      }
    }
    
  } catch (error) {
    logger.error('❌ Fehler beim Debuggen der Datenbank:', error);
    
    if (error instanceof Error) {
      if (error.message.includes('ECONNREFUSED')) {
        logger.error('💡 Lösungsvorschlag: Stelle sicher, dass MongoDB läuft');
      } else if (error.message.includes('authentication')) {
        logger.error('💡 Lösungsvorschlag: Prüfe die MongoDB-Zugangsdaten');
      }
    }
    
  } finally {
    await mongoose.disconnect();
    logger.info('🔌 MongoDB-Verbindung geschlossen');
  }
};

// Nur ausführen, wenn direkt aufgerufen
if (require.main === module) {
  debugDB();
}

export { debugDB }; 