// Shape of the API that src/preload/preload.ts exposes to the window.
interface OptOutApi {
  versions: { electron: string; chrome: string };
}

interface Window {
  optOut: OptOutApi;
}
