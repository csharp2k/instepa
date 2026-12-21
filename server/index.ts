import { createApp } from './app';

const port = Number(process.env.PORT ?? 8787);
createApp().listen(port, () => {
  console.log(`Instepa local backend on http://localhost:${port}  (GET /health)`);
  console.log('App: EXPO_PUBLIC_API_URL=http://localhost:' + port + ' npm run web');
});
