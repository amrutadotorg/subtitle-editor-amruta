import test from "node:test";
import assert from "node:assert/strict";
import type WaveSurfer from "wavesurfer.js";
import RegionsPlugin, {
  type Region,
  type RegionParams,
} from "wavesurfer.js/dist/plugins/regions.esm.js";
import type { RegionMapEntry } from "../components/waveform-visualizer/use-label-measurements";
import {
  createRegionForSubtitle,
  getRegionsPlugin,
  type RegionsPluginInstance,
} from "../components/waveform-visualizer/utils";
import type { Subtitle } from "../types/subtitle";
import "./helpers/render";

test("getRegionsPlugin finds the v8 regions plugin instance", () => {
  const plugin = RegionsPlugin.create();
  const wavesurfer = {
    getActivePlugins: () => [plugin],
  } as unknown as WaveSurfer;

  assert.equal(getRegionsPlugin(wavesurfer), plugin);
});

test("getRegionsPlugin returns undefined when no regions plugin is registered", () => {
  const wavesurfer = {
    getActivePlugins: () => [{}],
  } as unknown as WaveSurfer;

  assert.equal(getRegionsPlugin(wavesurfer), undefined);
});

test("createRegionForSubtitle disables automatic content overlapping", () => {
  const calls: RegionParams[] = [];
  const region = {
    element: document.createElement("div"),
  } as unknown as Region;
  const regionsPlugin = {
    addRegion: (options: RegionParams) => {
      calls.push(options);
      return region;
    },
  } as unknown as RegionsPluginInstance;
  const subtitle: Subtitle = {
    uuid: "cue-1",
    id: 1,
    startTime: "00:00:01,000",
    endTime: "00:00:02,000",
    text: "Hello",
  };
  const map = new Map<string, RegionMapEntry>();

  const entry = createRegionForSubtitle({
    regionsPlugin,
    subtitle,
    trackId: "track-1",
    trackIndex: 0,
    trackCount: 1,
    theme: "light",
    subtitleToRegionMap: map,
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.avoidOverlapping, false);
  assert.equal(entry.region, region);
  assert.equal(map.get("cue-1")?.region, region);
});
