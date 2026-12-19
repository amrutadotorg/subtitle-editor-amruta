# Plan migracji: `wavesurfer.js` 7 → 8

Status: **zaakceptowany do wykonania** · repo: `subtitle-editor` · data analizy: 2026-12-19

## Cel

Podnieść `wavesurfer.js` z `7.12.12` do `8.1.2`, zachowując:

- renderowanie regionów dla wszystkich ścieżek i wszystkich cue (także nakładających się),
- ręczne pozycjonowanie regionów w track lane'ach (`top`/`height`/`position`),
- dragging/resizing regionów z clampowaniem do sąsiadów i długości audio,
- preview overlaye (`usePreviewRegions`),
- scroll/zoom, seek z waveformu, synchronizację z `VideoPlayer` i `resumePlayback`,
- PWA/offline, których v8 nie dotyka.

## Ustalone decyzje

- Zostajemy przy `@wavesurfer/react@1.0.14` (peer `wavesurfer.js >=7.7.14`) i obecnych pluginach; bezpośrednie `WaveSurfer.create` tylko jeśli manualny smoke wykaże błąd runtime wrappera.
- Importy pluginów zostają przy `wavesurfer.js/dist/plugins/*.esm.js`; ewentualny cleanup na `wavesurfer.js/plugins/*` osobno.
- Usuwamy monkey-patch `Reflect.set(rp, "avoidOverlapping", ...)`; `avoidOverlapping: false` trafia do obu miejsc `addRegion`: regionu cue (`createRegionForSubtitle`) i preview overlay (`use-preview-regions`).
- `play()`: w obu wywołaniach (`resumePlayback` i efekt `isPlaying`) `.catch` woła `warnDev` oraz `onPlayPause(false)`, żeby UI nie został w stanie „playing” po odrzuceniu.
- Testy: dopisujemy wąskie testy jednostkowe dla `getRegionsPlugin` (z prawdziwym `RegionsPlugin.create()`) i dla `avoidOverlapping: false` w `createRegionForSubtitle`; cięższy lifecycle zostaje w manualnym smoke.
- Praca bezpośrednio na `main`, atomowe commity (bez długowiecznej gałęzi/worktree).
- Build/deploy wyłącznie przez compose z `~/containers`: backup `subtitle-editor:prod` → `docker compose build --pull subtitle_editor` → parity/smoke na `subtitle-editor:prod` → `docker compose up -d subtitle_editor` → nginx reload → purge. Manualny smoke w przeglądarce po deployu na produkcji, z gotowym rollbackiem.
- Terminy `Waveform region`, `Preview overlay`, `Track lane` są w `GLOSSARY.md`; po udanym deployu usuwamy ten plan. ADR nie tworzymy.

## Zweryfikowany stan wejściowy

Test w izolowanym worktree z `wavesurfer.js@8.1.2` + `typescript@7.1.2`:

- `lint`, `format:check`, `test` (353/353) i `knip` przechodzą,
- `typecheck` / `build` **nie przechodzi**: 8 błędów TS w 3 plikach waveformu.

Błędy:

- `components/waveform-visualizer/utils.ts`: `RegionsPlugin` jest wartością, nie typem (4×),
- `components/waveform-visualizer/use-preview-regions.ts`: `RegionsPlugin` jako typ, `SingleRegion | undefined`, `overlay` possibly undefined (3×),
- `components/waveform-visualizer/use-waveform-regions.ts`: implicit `any` na `region` (1×).

Fakty potwierdzone w v8:

- `RegionsPlugin.create()` zwraca `new Defined(...)`, gdzie `Defined extends BasePlugin`, więc `instanceof RegionsPlugin` działa; typ instancji to `ReturnType<typeof RegionsPlugin.create>`.
- `avoidOverlapping` to opcja per-region (domyślnie `true`): `false` wyłącza przesuwanie contentu i ignoruje region przy układaniu contentu innych regionów.
- W repo są tylko dwa wywołania `addRegion`: region cue w `createRegionForSubtitle` (ma HTML `content`) i preview overlay w `use-preview-regions` (brak `content`, flaga bez efektu, ale ustawiamy dla spójności).
- `play()` zwracało `Promise<void>` już w v7; w v8 nadal. Obecnie odrzucenie nie jest łapane — `try/catch` obejmuje tylko błędy synchroniczne.
- Kod nie woła bezpośrednio `load()`, `loadBlob()` ani `getMediaElement()`. Ładowanie idzie przez `@wavesurfer/react`, które ma własny `.catch`; v8 dokłada no-op handler do promisa ładowania i nie emituje `error` przy superseded load. Brak listenera `error` w apce — zmiany `AbortError` nie wymagają kodu, osobny UX błędów jest poza zakresem.
- `zoom()` w v8 rzuca `No audio loaded`, gdy `decodedData` jest puste; apka woła `zoom` tylko na `ready`, a v8 ustawia `decodedData` przed `ready` w obu ścieżkach (peaks i natywne dekodowanie). Mimo to sprawdzamy to w smoke na pliku z cache peaks i >30 s.
- v8 nadal dokumentuje w README `wavesurfer.js/dist/plugins/regions.esm.js` i eksportuje zarówno `./dist/plugins/*.esm.js`, jak i `./plugins/*`; testy importują typ `Region` z `dist/...esm.js`.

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
5. **`play()` zwraca `Promise<void>`** — wywołania bez `await` powinny obsługiwać odrzucenie (np. autoplay policy) i przywracać stan przycisku.
6. **`load()` / `loadBlob()` / `getMediaElement()`** — sprawdzone: brak bezpośrednich użyć w kodzie; `@wavesurfer/react` obsługuje odrzucenia ładowania.
7. **Ścieżki importu** `wavesurfer.js/dist/plugins/*.esm.js` — zostają w tej migracji (nadal wspierane i używane w README v8).

## Zakres plików

| Plik                                                                    | Zmiana                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json` / `package-lock.json`                                    | `wavesurfer.js`: `^7.12.6` → `^8.1.2`                                                                                                                                                                                   |
| `components/waveform-visualizer/utils.ts`                               | typ `RegionsPluginInstance = ReturnType<typeof RegionsPlugin.create>`, type guard w `getRegionsPlugin`, adnotacje parametrów, `avoidOverlapping: false` w `createRegionForSubtitle`, jawne sprawdzanie `region.element` |
| `components/waveform-visualizer/use-preview-regions.ts`                 | użycie `getRegionsPlugin` + `RegionsPluginInstance`, uproszczenie tworzenia/aktualizacji `overlay` eliminujące `\| undefined`, `avoidOverlapping: false` przy `addRegion`, jawne sprawdzanie `element`                  |
| `components/waveform-visualizer/use-waveform-regions.ts`                | typowanie `region` w `getRegions().forEach`, dostosowanie do typu pluginu                                                                                                                                               |
| `components/waveform-visualizer/index.tsx`                              | usunięcie `Reflect.set(..., "avoidOverlapping", ...)`, obsługa Promise z `wavesurfer.play()` (`warnDev` + `onPlayPause(false)`) w `resumePlayback` i efekcie `isPlaying`, dodanie `onPlayPause` do zależności efektu    |
| `components/waveform-visualizer/use-label-measurements.ts`              | sprawdzenie zawężeń `region.element` po zmianie typu                                                                                                                                                                    |
| `tests/waveform-region-handles.test.ts`                                 | dostosowanie typu/importu jeśli wymagane; zachowanie asercji DOM                                                                                                                                                        |
| nowy test jednostkowy (np. `tests/waveform-visualizer-regions.test.ts`) | type guard `getRegionsPlugin` z `RegionsPlugin.create()`; `createRegionForSubtitle` przekazuje `avoidOverlapping: false` do `addRegion`                                                                                 |
| `README.md`, `docs/agents/architecture.md`                              | `wavesurfer.js 8` po migracji                                                                                                                                                                                           |
| `GLOSSARY.md`                                                           | już zaktualizowane o `Waveform region`, `Preview overlay`, `Track lane`                                                                                                                                                 |
| ten plik                                                                | usunąć po udanym deployu i smoke                                                                                                                                                                                        |

## Kroki wykonania

1. **Punkt wyjścia** `main` z React 19.3 / TS 7 / Motion 15; praca bezpośrednio na `main`, atomowe commity.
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
   - wszystkie `RegionsPlugin` w pozycjach typów zamienić na `RegionsPluginInstance`,
   - w `createRegionForSubtitle` dodać `avoidOverlapping: false` do `regionsPlugin.addRegion(...)`.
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
   - obsłużyć Promise z `wavesurfer.play()` w `resumePlayback` oraz w efekcie `isPlaying`:
     ```ts
     void wavesurfer.play().catch((error) => {
       warnDev("Failed to start waveform playback:", error);
       onPlayPause(false);
     });
     ```
     zachowując `try/catch` dla błędów synchronicznych i dodając `onPlayPause` do zależności efektu.
7. **Testy i dokumentacja**:
   - dodać testy: `getRegionsPlugin` z prawdziwym `RegionsPlugin.create()` (znajduje plugin, zwraca `undefined` gdy go nie ma) i `createRegionForSubtitle` przekazuje `avoidOverlapping: false`,
   - uruchomić pełny zestaw testów,
   - zaktualizować wzmianki o wersji na `wavesurfer.js 8` w `README.md` i `docs/agents/architecture.md`.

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

Następnie, z `~/containers`:

1. `docker compose config -q`
2. Backup: `docker image tag subtitle-editor:prod "subtitle-editor:prod-prev-$(date +%Y-%m-%d-%H%M%S)"`.
3. `docker compose build --pull subtitle_editor` (buduje `subtitle-editor:prod` na hoście).
4. Parity/smoke na `subtitle-editor:prod` z fixtures: **37/37** + **55/55**.
5. Deploy: `docker compose up -d subtitle_editor`; poczekać na `healthy`; `docker exec nginx nginx -t && docker exec nginx nginx -s reload`; purge Cloudflare `uv run --project ~/SCRIPTS/py_amr -m waf.purge_cache --host subtitle-editor.amruta.org`; weryfikacja endpointów (`/api/health`, `/serwist/sw.js`, `/sw.js`, `/offline`, `/manifest.json`).
6. Manualny smoke w przeglądarce na produkcji (po deployu, nie da się pokryć testami jednostkowymi):
   - waveform dla pojedynczego i wielu plików/tracków,
   - nakładające się cue — regiony widoczne i klikalne, content/etykiety się nie przesuwają,
   - drag/resize regionu z clampem do sąsiadów i do długości audio,
   - preview overlay podczas bulk offset: widoczny, nieklikalny, brak resztek po anulowaniu,
   - zoom na pliku z cache peaks oraz na klipie >30 s (v8 `zoom()` wymaga `decodedData`),
   - szybka podmiana pliku / superseded load (`AbortError`) i błąd ładowania,
   - scroll kółkiem, seek kliknięciem, play/pause, powrót z `VideoPlayer`,
   - motyw jasny/ciemny i kolory regionów/handli,
   - offline/PWA bez regresji.
7. Rollback (gdy regresja): retag `subtitle-editor:prod-prev-<ts>` jako `subtitle-editor:prod`, `docker compose up -d subtitle_editor`, `nginx -t && nginx -s reload`, purge CF. Migracja nie zmienia PWA ani bazy, więc rollback jest bezpieczny.
8. Po udanym smoke: usunąć ten plan z repo.

## Ryzyka

| Ryzyko                                                               | Mitygacja                                                                                                                    |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `avoidOverlapping: false` nie odtworzy dokładnie układu etykiet z v7 | manualny smoke nakładających się cue; porównanie wyglądu                                                                     |
| `@wavesurfer/react` niekompatybilny z v8                             | peer `>=7.7.14` i wcześniejszy test compile; w razie błędu runtime przejść na bezpośrednie `WaveSurfer.create` w `useEffect` |
| `play()` Promise odrzuca przy autoplay policy                        | `.catch` → `warnDev` + `onPlayPause(false)` w obu wywołaniach                                                                |
| `zoom()` w v8 rzuca bez `decodedData`                                | apka woła tylko na `ready`; smoke na cache peaks i >30 s                                                                     |
| Superseded load / `AbortError`                                       | wrapper i v8 tłumią odrzucenie; smoke szybkiej podmiany pliku                                                                |
| TS 7 + nowe typy v8                                                  | najpierw `bun check`/`next build`, potem testy                                                                               |
