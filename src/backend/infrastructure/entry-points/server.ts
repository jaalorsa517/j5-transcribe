import { resolve } from 'node:path';
import { loadAppConfig } from '@infrastructure/config/env.config';
import { createAppContainer } from '@infrastructure/config/container.config';
import { createHttpApp } from '@infrastructure/entry-points/http/app';

async function bootstrap(): Promise<void> {
  const config = loadAppConfig(process.cwd());
  const container = createAppContainer(config);

  await container.recoverPendingJobs();

  const clientDistDir = resolve(process.cwd(), 'dist/client');
  const app = createHttpApp(container, clientDistDir);

  const server = app.listen(config.port, config.host, (error?: Error) => {
    if (error) {
      throw error;
    }
    console.log(
      `[j5-transcribe] Servidor listo en http://${config.host}:${config.port} -> IA: ${config.aiBaseUrl}`,
    );
  });

  const gracefulShutdown = () => {
    server.close(() => {
      container.shutdown();
      process.exit(0);
    });
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

void bootstrap();
