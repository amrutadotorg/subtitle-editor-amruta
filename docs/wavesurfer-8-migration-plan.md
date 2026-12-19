# Plan migracji: `wavesurfer.js` 7 → 8

Status: **plan do wykonania** · repo: `subtitle-editor` · data analizy: 2026-12-19

## Cel

Podnieść `wavesurfer.js` z `7.12.12` do `8.1.2`, zachowując:

- renderowanie regionów dla wszystkich ścieżek i wszystkich cue (także nakładających się),
- ręczne pozycjonowanie regionów w lane'ach (`top`/`height`/`position`),
- dragging/resizing regionów z clampowaniem do sąsiadów i długości audio,
- preview-offset overlays (`usePreviewRegions`),
- scroll/zoom, seek z waveformu, synchronizację z `VideoPlayer` i `resumePlayback`,
- PWA/offline, których v8 nie dotyka.

## Zweryfikowany stan wejściowy

Test w izolowanym worktree z `wavesurfer.js@8.1.2` + `typescript@7.1.2`:

- `lint`, `format:check`, `test` (353/353) i `knip` przechodzą,
- `typecheck` / `build` **nie przechodzi**: 8 błędów TS w 3 plikach waveformu.

Błędy:

- `components/waveform-visualizer/utils.ts`: `RegionsPlugin` jest wartością, nie typem (4×),
- `components/waveform-visualizer/use-preview-regions.ts`: `RegionsPlugin` jako typ, `SingleRegion | undefined`, `overlay` possibly undefined (3×),
- `components/waveform-visualizer/use-waveform-regions.ts`: implicit `any` na `region` (1×).

## Zmiany łamiące w v8 istotne dla projektu

1. **Pluginy są teraz `DefinedPlugin` (`definePlugin`)**
   - default export `RegionsPlugin` / `Timeline` / `Hover` nie jest już typem klasy,
   - `RegionsPlugin.create()` nadal działa i zwraca instancję będącą `BasePlugin` + API,
   - `RegionsPlugin` nie może być używany jako adnotacja typu.
2. **`avoidOverlapping` zmienił znaczenie i implementację**
   - w v7 `RegionsPlugin` miał metodę `avoidOverlapping(region)`, którą kod nadpisywał przez `Reflect.set(rp, "avoidOverlapping", () => {})`,
   - w v8 to opcja per-region (`RegionParams.avoidOverlapping`, domyślnie `true`) obsługująca przesuwanie etykiet contentu; wewnętrzna funkcja nie jest już metodą instancji, więc dotychczasowy monkey-patch przestaje działać,
   - bez zmiany wszystkie regiony z `content` mogą dostać automatycznie przesuwane etykiety.
3. **`Region.element` może być `null`** — trzeba jawnie zawężać typ przed użyciem.
4. **`getActivePlugins()` zwraca `GenericPlugin[]`** — potrzebny type guard zwracający typ instancji.
5. **`play()` zwraca `Promise<void>`** — wywołania bez `await` powinny obsługiwać odrzucenie (np. autoplay policy).
6. **`load()` / `loadBlob()`** odrzucają `AbortError` przy superseded load; `getMediaElement()` zwraca `null` dla backendu WebAudio (sprawdzić, czy kod tego używa — obecnie brak użyć).
7. **Ścieżki importu** `wavesurfer.js/dist/plugins/*.esm.js` są nadal eksportowane w v8; można je zostawić lub przejść na `wavesurfer.js/plugins/*` dopiero po zielonym buildzie.

## Zakres plików

| Plik                                                       | Zmiana                                                                                                                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json` / `package-lock.json`                       | `wavesurfer.js`: `^7.12.6` → `^8.1.2`                                                                                                                            |
| `components/waveform-visualizer/utils.ts`                  | typ `RegionsPluginInstance = ReturnType<typeof RegionsPlugin.create>`, type guard w `getRegionsPlugin`, adnotacje parametrów, jawne sprawdzanie `region.element` |
| `components/waveform-visualizer/use-preview-regions.ts`    | użycie `getRegionsPlugin` + `RegionsPluginInstance`, uproszczenie tworzenia/aktualizacji `overlay` eliminujące `                                                 | undefined`, `avoidOverlapping: false`przy`addRegion` |
| `components/waveform-visualizer/use-waveform-regions.ts`   | typowanie `region` w `getRegions().forEach`, dostosowanie do typu pluginu                                                                                        |
| `components/waveform-visualizer/index.tsx`                 | usunięcie `Reflect.set(..., "avoidOverlapping", ...)`, `avoidOverlapping: false` przy tworzeniu regionów, obsługa Promise z `wavesurfer.play()`                  |
| `components/waveform-visualizer/use-label-measurements.ts` | ewentualne zawężenia `region.element` po zmianie typu                                                                                                            |
| `tests/waveform-region-handles.test.ts`                    | dostosowanie typu/importu jeśli wymagane; zachowanie asercji DOM                                                                                                 |
| `README.md`, `docs/agents/architecture.md`                 | `wavesurfer.js 8` po migracji                                                                                                                                    |
| ten plik                                                   | usunąć po zakończeniu migracji (lub oznaczyć jako wykonany)                                                                                                      |

## Kroki wykonania

1. **Worktree/branch** `feat/wavesurfer-8`; punkt wyjścia `main` z React 19.3 / TS 7 / Motion 15.
2. **Bump zależności**:
   ```bash
   npm install wavesurfer.js@^8.1.2
   ```
3. **Typy pluginów**:
   - w `utils.ts`:
     ```ts
     export type RegionsPluginInstance = ReturnType<
       typeof RegionsPlugin.create
     >;
     export const getRegionsPlugin = (
       wavesurfer: WaveSurfer,
     ): RegionsPluginInstance | undefined =>
       wavesurfer
         .getActivePlugins()
         .find(
           (plugin): plugin is RegionsPluginInstance =>
             plugin instanceof RegionsPlugin,
         );
     ```
   - wszystkie `RegionsPlugin` w pozycjach typów zamienić na `RegionsPluginInstance`; sprawdzić `instanceof RegionsPlugin` w runtime (v8 zwraca klasę z `definePlugin`).
4. **`use-preview-regions.ts`**:
   - użyć `getRegionsPlugin(wavesurfer)` zamiast lokalnego `find` + rzutowania,
   - stworzyć `overlay` tak, by po gałęzi `if/else` typ był `Region` (bez `undefined`),
   - dodać `avoidOverlapping: false` w `regionsPlugin.addRegion(...)`,
   - po pobraniu `overlay.element` sprawdzić `if (!element) return;`.
5. **`use-waveform-regions.ts` / `utils.ts`**:
   - dodać adnotację `region: Region` w callbacku `getRegions().forEach`,
   - sprawdzić wszystkie użycia `region.element` (w tym `positionRegionElement`, `applyRegionHandleStyles`) pod kątem `null`.
6. **`index.tsx`**:
   - usunąć monkey-patch `Reflect.set(rp, "avoidOverlapping", ...)`,
   - przekazywać `avoidOverlapping: false` przy każdym `createRegionForSubtitle` / `addRegion`, aby zachować obecne ręczne układanie etykiet i regionów,
   - obsłużyć Promise z `wavesurfer.play()` (`void ...catch((error) => warnDev(...))`), zachowując istniejące `try/catch` dla błędów synchronicznych.
7. **Testy i dokumentacja**:
   - uruchomić istniejący zestaw 353 testów (w tym `waveform-region-handles`, `waveform-peaks-cache`, `waveform-region-handles`),
   - zaktualizować wzmianki o wersji na `wavesurfer.js 8`,
   - usunąć ten plan po wdrożeniu.

## Weryfikacja (bramka przed deployem)

```bash
npm ci
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run knip
npm run build
```

Następnie:

1. `docker build -f Dockerfile.prod -t subtitle-editor:wavesurfer8 .`
2. Parity/smoke na obrazie (`scripts/parity-smoke.mjs`, fixtures): **37/37** + **55/55**.
3. Manualny smoke w przeglądarce (nie da się pokryć testami jednostkowymi):
   - waveform dla pojedynczego i wielu plików/tracków,
   - nakładające się cue — regiony widoczne i klikalne, bez przesuwania etykiet,
   - drag/resize regionu z clampem do sąsiadów i do długości audio,
   - preview offset (overlay) podczas bulk offset, brak resztek po anulowaniu,
   - scroll kółkiem, zoom, seek kliknięciem, play/pause, powrót z `VideoPlayer`,
   - motyw jasny/ciemny i kolory regionów/handli,
   - offline/PWA bez regresji.
4. Deploy z backupem obrazu (`subtitle-editor:prod-prev-...`), `nginx -t && nginx -s reload`, purge CF, weryfikacja endpointów.
5. Rollback: przywrócenie poprzedniego obrazu; migracja nie zmienia PWA ani bazy, więc rollback jest bezpieczny.

## Ryzyka

| Ryzyko                                                               | Mitygacja                                                                                                                                     |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `avoidOverlapping: false` nie odtworzy dokładnie układu etykiet z v7 | manualny smoke nakładających się cue; porównanie screenshotów/DOM                                                                             |
| `@wavesurfer/react` niekompatybilny z v8                             | sprawdzić peer/runtime w testach; w razie problemu przejść na bezpośrednie `WaveSurfer.create` w `useEffect` lub poczekać na release wrappera |
| `play()` Promise odrzuca przy autoplay policy                        | `.catch(warnDev)` przy wszystkich wywołaniach                                                                                                 |
| Zmiana ścieżek eksportów pluginów                                    | zostawić obecne `dist/plugins/*.esm.js` (nadal wspierane) do czasu zielonego builda                                                           |
| TS 7 + nowe typy v8                                                  | najpierw `bun check`/`next build`, potem testy                                                                                                |
