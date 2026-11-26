import app from './app.js';
import { env } from './config/env.js';
import { getDb, closeDb } from './database/db.js';
import { runMigrations } from './database/migrate.js';
import { seedDatabase } from './database/seed.js';

async function bootstrap() {
  try {
    console.log(`Starting mobi. backend server in [${env.NODE_ENV}] mode...`);
    
    // Connect to database and run migrations
    await getDb();
    await runMigrations();

    // Auto seed in development or test if DB is fresh
    if (env.NODE_ENV !== 'production') {
      try {
        await seedDatabase();
      } catch (e) {
        console.log('Seed check completed.');
      }
    }

    const server = app.listen(env.PORT, env.HOST, () => {
      console.log(`=======================================================`);
      console.log(`🚀 mobi. Backend API is running on http://${env.HOST}:${env.PORT}`);
      console.log(`🌐 UI Preview available at http://localhost:${env.PORT}/index.html`);
      console.log(`🏥 Health check at http://localhost:${env.PORT}/health`);
      console.log(`=======================================================`);
    });

    const shutdown = async (signal) => {
      console.log(`\nReceived ${signal}. Gracefully shutting down...`);
      server.close(async () => {
        await closeDb();
        console.log('Database connection closed. Goodbye.');
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

bootstrap();
