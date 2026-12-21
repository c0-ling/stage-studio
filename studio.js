"use strict";

const el = id => document.getElementById(id);
const canvas = el("stage");
const stageView = el("stage-view");
const ctx = canvas.getContext("2d");
const palette = ["#bcaaff", "#82e1cc", "#ffb689", "#8dc1ff", "#f7a0cb", "#efe29a"];
const limits = {width: [3, 40], depth: [3, 40], steps: [0, 10], rise: [.05, 1]};
const presets = {
  generic: {width: 12, depth: 9, steps: 3, rise: .4},
  ntu: {width: 12, depth: 11.5, steps: 4, rise: .4, run: .9, lower: 2.6,
    sideWidth: .95, sideSteps: 9, zones: true}
};
const defaultLight = {on: false, color: "#ffd797", x: 0, z: 1, radius: 3, intensity: 65, count: 6};
const washColors = {off: null, warm: "#ffd797", red: "#ff5148", amber: "#ff9f37",
  blue: "#627fff", purple: "#ba69ff", green: "#5fde9b", white: "#fff5e6"};
const lightingOptions = {
  wash: {off: "全暗", warm: "暖白", red: "紅色系", amber: "橙黃色系", blue: "藍色系", purple: "紫色系", green: "綠色系", white: "白色系"},
  effect: {fast: "快閃", slow: "慢閃", flow: "流動", blackout: "暫時熄燈"},
  front: {off: "全暗", all: "全亮", dim: "微亮", upper: "台上", lower: "台下", upperLeft: "台上左",
    upperRight: "台上右", lowerLeft: "台下左", lowerRight: "台下右", center: "中間", left: "左半舞台", right: "右半舞台", solo: "跟隨選取舞者"}
};
const effectZones = {all: "全舞台", left: "左半舞台", right: "右半舞台", upper: "台上", lower: "台下", center: "中間"};
const frontChannels = ["台上左", "台下左", "中間左", "中間右", "台上右", "台下右"];
const lightPatterns = {
  steady: [false, false, false], alternate: [true, false, false], pulse: [false, true, false],
  alternatePulse: [true, true, false], flow: [false, false, true],
  flowPulse: [false, true, true], flowAlternate: [true, false, true]
};
const basicLightColors = {
  red: "#ff2828", amber: "#ffae38", green: "#36c96a",
  blue: "#00a9ed", purple: "#954dff", white: "#fff5e6"
};
const basicLightBeats = 8;
const defaultTruss = {on: true, z: -3};
const trussLayoutVersion = 2;
const propTypes = {
  none: "無", doubleLong: "雙長", doubleShort: "雙短", singleLong: "單長",
  singleShort: "單短", doublePoi: "雙球", doubleFan: "雙扇", dragon: "龍棍"
};
const propPreviewRadii = {
  none: [0, 0], doubleLong: [.95, .8], doubleShort: [.65, .48],
  singleLong: [.8, .7], singleShort: [.55, .42], doublePoi: [.85, .7],
  doubleFan: [.85, .55], dragon: [1.12, .55]
};
const bodyPreviewRadius = .23;
const collisionColor = "#ff485f";
const filmingDepth = 4;
const filmingGap = 2.5;
const audienceDepth = 3.5;
const dancerHeight = 1.65;
const minElevation = 7 * Math.PI / 180;
const maxElevation = 94 * Math.PI / 180;
const audio = el("audio");
const maxTime = 24 * 60 * 60;
const propMotions = {propHorizontal: "水平旋轉", propVertical: "立面旋轉", propSwing: "左右擺動", propFigureEight: "八字繞行"};
const motions = {turn: "轉身", sway: "搖擺", hop: "輕跳", nod: "點頭", ...propMotions};
const motionDuration = .8;
let audioUrl;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = value => Math.round(value * 100) / 100;
const initialFormation = [
  [-4, -.8], [-2.5, .7], [-1, 2.2], [1, 2.2], [2.5, .7], [4, -.8]
];
const demo = {
  stage: {preset: "ntu", ...presets.ntu},
  light: {...defaultLight},
  lighting: {bpm: null, firstBeat: 0, wash: [], effect: [], front: [], scenes: [], faceScenes: []},
  truss: {...defaultTruss, rearLayout: trussLayoutVersion, z: defaultTrussZ({...presets.ntu, preset: "ntu"})},
  showNames: true,
  showPropBounds: true,
  dancers: palette.map((color, i) => ({id: "d" + i, name: "舞者 " + "ABCDEF"[i], color, route: []})),
  frames: [{time: 0, poses: Object.fromEntries(initialFormation.map(([x, z], i) =>
    ["d" + i, {x, z, angle: 0}]))}]
};
const storageKey = "stage-studio-project-v1";
let project = structuredClone(demo);
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) project = validate(JSON.parse(saved));
} catch {}
let selected = project.dancers[0]?.id;
let time = 0;
const defaultAngle = -.24;
const defaultElevation = .57;
let angle = defaultAngle;
let elevation = defaultElevation;
let zoom = 1;
let topView = false;
let audienceView = false;
let viewPan = {x: 0, y: 0};
let lightDraft;
let lightOverride = false;
let frontDraft = frontChannels.map(() => false);
let frontOverride = false;
let lightPreviewStarted = 0;
let lightPreviewRunning = false;
let lightPreviewDuration = Infinity;
let lightPreviewTime = 0;
let lightPreviewFrame;
let timelineLength = 20;
let trackDrag;
let selectedTrack;
let trackClipboard;
const undoStack = [];
const redoStack = [];
let committedProject = JSON.stringify(project);
let selectedClip;
let routeMode = false;
let freehand = false;
let bendMode = false;
let copiedFormation;
let routeHits = [];
let alignment = [];
let gridSnap;
let playing = false;
let presenting = false;
let syncingAudio = false;
let playbackRun = 0;
let lastTick;
let drag;
let hits = [];
let viewWidth = 0;
let viewHeight = 0;
let raf;

function validate(data) {
  const valid = condition => { if (!condition) throw new Error("JSON 專案格式不正確"); };
  valid(data?.stage && Array.isArray(data.dancers) && Array.isArray(data.frames));
  const stage = {};
  for (const [name, [min, max]] of Object.entries(limits)) {
    const value = data.stage[name];
    valid(Number.isFinite(value) && value >= min && value <= max);
    stage[name] = name === "steps" ? Math.round(value) : value;
  }
  stage.preset = data.stage.preset === "ntu" ? "ntu" : "generic";
  if (stage.preset === "ntu") {
    Object.assign(stage, presets.ntu, {zones: data.stage.zones !== false});
  }
  const ids = new Set();
  const dancers = data.dancers.map(({id, name, color, prop, route, routeShape, actions, boundsCues}) => {
    valid(typeof id === "string" && /^[a-z0-9-]{1,48}$/i.test(id) && !ids.has(id));
    valid(typeof name === "string" && name.trim() && name.length <= 40 && /^#[0-9a-f]{6}$/i.test(color));
    ids.add(id);
    const points = route ?? [];
    valid(Array.isArray(points));
    const pointTimes = new Set();
    const savedRoute = points.map(({time, x, z, angle, control}) => {
      valid([time, x, z, angle].every(Number.isFinite) && time > 0 && time <= maxTime && !pointTimes.has(time));
      pointTimes.add(time);
      const point = {time, ...bounded({x, z, angle}, stage)};
      if ([control?.x, control?.z].every(Number.isFinite)) point.control = bounded({...control, angle: 0}, stage);
      return point;
    }).sort((a, b) => a.time - b.time);
    const savedActions = Array.isArray(actions) ? actions.filter(cue =>
      Number.isFinite(cue?.time) && cue.time >= 0 && cue.time <= maxTime - motionDuration &&
      Object.hasOwn(motions, cue.type)).map(({time, type}) => ({time, type})).sort((a, b) => a.time - b.time) : [];
    return {id, name, color, route: savedRoute, actions: savedActions, routeShape: routeShape === "curve" ? "curve" : "line",
      prop: readPropBounds(prop), boundsCues: readBoundsCues(boundsCues)};
  });
  const times = new Set();
  const frames = data.frames.map(({time, poses, clip}) => {
    valid(Number.isFinite(time) && time >= 0 && time <= maxTime && !times.has(time));
    times.add(time);
    const entries = dancers.map(({id}) => {
      const pose = poses?.[id];
      valid(pose && [pose.x, pose.z, pose.angle].every(Number.isFinite));
      return [id, bounded(pose, stage)];
    });
    const saved = {time, poses: Object.fromEntries(entries)};
    if (Number.isFinite(clip?.start) && Number.isFinite(clip?.end) && clip.end > clip.start) {
      saved.clip = {start: clip.start, end: clip.end};
    }
    return saved;
  }).sort((a, b) => a.time - b.time);
  valid(frames[0]?.time === 0);
  for (const dancer of dancers) {
    dancer.route = dancer.route.filter(point => point.time < frames.at(-1).time && !times.has(point.time));
  }
  const light = data.light ?? defaultLight;
  const oldLayout = stage.preset === "ntu" && data.truss?.rearLayout !== trussLayoutVersion;
  const trussZ = oldLayout ? defaultTrussZ(stage) : finiteOr(data.truss?.z, defaultTrussZ(stage));
  const truss = {on: data.truss?.on ?? stage.preset === "ntu", rearLayout: trussLayoutVersion,
    z: trussPosition(stage, trussZ)};
  return {stage, dancers, frames, truss, lighting: readLighting(data.lighting), showNames: data.showNames !== false,
    showPropBounds: data.showPropBounds !== false, light: {
    on: light.on === true,
    count: Math.round(clamp(finiteOr(light.count, 6), 4, 6)),
    color: /^#[0-9a-f]{6}$/i.test(light.color) ? light.color : defaultLight.color,
    x: clamp(finiteOr(light.x, 0), -20, 20),
    z: clamp(finiteOr(light.z, 1), -20, 20),
    radius: clamp(finiteOr(light.radius, 3), .1, 20),
    intensity: clamp(finiteOr(light.intensity, 65), 0, 100)
  }};
}

function readLighting(data) {
  const bpm = Number.isInteger(data?.bpm) && data.bpm >= 1 && data.bpm <= 400 ? data.bpm : null;
  const lighting = {bpm, firstBeat: clamp(finiteOr(data?.firstBeat, 0), 0, maxTime)};
  for (const [track, options] of Object.entries(lightingOptions)) {
    const cues = Array.isArray(data?.[track]) ? data[track] : [];
    const byTime = new Map();
    for (const cue of cues) {
      if (!Number.isFinite(cue?.time) || cue.time < 0 || cue.time > maxTime || !Object.hasOwn(options, cue.value)) continue;
      byTime.set(cue.time, {time: cue.time, value: cue.value,
        zone: Object.hasOwn(effectZones, cue.zone) ? cue.zone : "all",
        duration: clamp(finiteOr(cue.duration, 2), .1, 600),
        note: typeof cue.note === "string" ? cue.note.slice(0, 300) : "",
        dancer: typeof cue.dancer === "string" ? cue.dancer : undefined});
    }
    lighting[track] = [...byTime.values()].sort((a, b) => a.time - b.time);
  }
  const scenes = new Map();
  for (const cue of Array.isArray(data?.scenes) ? data.scenes : []) {
    if (!Number.isFinite(cue?.time) || cue.time < 0 || cue.time > maxTime) continue;
    const end = Number.isFinite(cue.end) && cue.end > cue.time && cue.end <= maxTime ? cue.end : undefined;
    const scene = {time: cue.time, end, ...readLightScene(cue)};
    scenes.set(sceneKey(scene), scene);
  }
  lighting.scenes = [...scenes.values()].sort((a, b) => a.time - b.time);
  const faceScenes = new Map();
  for (const cue of Array.isArray(data?.faceScenes) ? data.faceScenes : []) {
    if (!Number.isFinite(cue?.time) || !Number.isFinite(cue.end) || cue.time < 0 ||
        cue.end <= cue.time || cue.end > maxTime) continue;
    faceScenes.set(cue.time, {time: cue.time, end: cue.end,
      front: frontChannels.map((_, index) => cue.front?.[index] === true)});
  }
  lighting.faceScenes = [...faceScenes.values()].sort((a, b) => a.time - b.time);
  return lighting;
}

function readLightScene(data) {
  const group = colors => Array.from({length: 6}, (_, i) => /^#[0-9a-f]{6}$/i.test(colors?.[i]) ? colors[i] : "#000000");
  return {a: group(data?.a), b: group(data?.b), bank: data?.bank === "b" ? "b" : "a",
    blackout: data?.blackout === true, effectOnly: data?.effectOnly === true,
    cycle: data?.cycle === true, flash: data?.flash === true,
    clock: data?.clock === "beat" || data?.clock === "seconds" ? data.clock : data?.cycle ? "seconds" : "beat",
    beats: [1, 2, 4, 8].includes(data?.beats) ? data.beats : 1,
    interval: clamp(finiteOr(data?.interval, 1), .3, 60),
    effects: ["fast", "slow", "flow"].filter(effect => Array.isArray(data?.effects) && data.effects.includes(effect)),
    front: frontChannels.map((_, i) => data?.front?.[i] === true)};
}

function sceneKey(cue) {
  return cue.time + ":" + Boolean(cue.effectOnly);
}

function sameCueSlot(track, cue, other, at) {
  return Math.abs(other.time - at) < 1e-7 &&
    (track !== "scenes" || Boolean(cue.effectOnly) === Boolean(other.effectOnly));
}

function beatSeconds() {
  return 60 / (project.lighting.bpm ?? 120);
}

function nearestBeat(at) {
  const origin = project.lighting.firstBeat;
  const beat = beatSeconds();
  const index = clamp(Math.round((at - origin) / beat), 0, Math.floor((maxTime - origin) / beat));
  return origin + index * beat;
}

function lightingStepSeconds(scene, minimum = .5) {
  if (scene.clock === "seconds") return Math.max(minimum, scene.interval);
  const beat = beatSeconds();
  return Math.max(scene.beats, Math.ceil(minimum / beat - 1e-8)) * beat;
}

function lightingPhase(scene, at, start, minimum = .5) {
  const duration = lightingStepSeconds(scene, minimum);
  const origin = project.lighting.firstBeat;
  const beat = beatSeconds();
  const firstChange = scene.clock === "seconds" ? start + duration :
    origin + Math.max(0, Math.ceil((start + duration - origin) / beat - 1e-8)) * beat;
  const offset = at - firstChange;
  if (offset < -1e-8) return {step: 0, progress: clamp((at - start) / (firstChange - start), 0, 1)};
  const previous = Math.floor(offset / duration + 1e-8);
  return {step: previous + 1, progress: clamp((offset - previous * duration) / duration, 0, 1)};
}

function lightingAt(at) {
  const {wash, effect, front, bpm} = project.lighting;
  const live = lightOverride;
  const scene = live && !lightDraft.effectOnly ? lightDraft : activeLightScene(at, false);
  const overlay = live && lightDraft.effectOnly ? lightDraft : activeLightScene(at, true);
  const motion = overlay ?? scene;
  const preview = live && motion === lightDraft;
  const start = preview ? (playing ? lightPreviewTime : project.lighting.firstBeat) : motion?.time ?? at;
  const clockTime = preview && !playing
    ? start + (lightPreviewRunning ? (performance.now() - lightPreviewStarted) / 1000 : 0) : at;
  const {step, progress} = motion ? lightingPhase(motion, clockTime, start, motion.effects.includes("slow") ? 1 : .5)
    : {step: 0, progress: 0};
  const washCue = wash.findLast(cue => cue.time <= at);
  const effectCue = effect.findLast(cue => cue.time <= at);
  const frontCue = front.findLast(cue => cue.time <= at);
  const fallback = washCue ? {...project.light, on: washCue.value !== "off",
    color: washColors[washCue.value] ?? project.light.color} : project.light;
  const flowing = motion?.effects.includes("flow");
  const switchBank = motion?.cycle && (!flowing && (motion.flash || motion.effects.some(item => item !== "flow"))
    ? Math.floor(step / 2) % 2 === 1 : step % 2 === 1);
  const bank = switchBank ? (scene?.bank === "a" ? "b" : "a") : scene?.bank;
  const back = scene ? {...project.light, on: true, colors: scene[bank]} : {...fallback};
  if (motion) {
    const pulsing = motion.flash || motion.effects.includes("fast") || motion.effects.includes("slow");
    if (flowing && project.truss.on) {
      back.flow = step % project.light.count;
      if (pulsing) back.level = .22 + .78 * (1 - progress) ** 2;
    } else {
      back.on &&= !pulsing || step % 2 === 0;
    }
  }
  const independentFront = frontOverride ? frontDraft : activeFaceScene(at)?.front;
  if (scene?.blackout) return {back: {...back, on: false}, scene, frontChannels: frontChannels.map(() => false)};
  if (scene || independentFront) return {back, scene, frontChannels: independentFront};
  const elapsed = at - (effectCue?.time ?? at);
  return {back, front: frontCue, effect: elapsed < (effectCue?.duration ?? 0) ? effectCue : undefined,
    phase: elapsed * (bpm ?? 120) / 60};
}

function activeLightScene(at, effectOnly) {
  return project.lighting.scenes.findLast(cue => (effectOnly === undefined || cue.effectOnly === effectOnly) &&
    cue.time <= at && (cue.end === undefined || at < cue.end));
}

function activeFaceScene(at) {
  return project.lighting.faceScenes.findLast(cue => cue.time <= at && at < cue.end);
}

function inLightZone(zone, column, level) {
  return zone === "all" || zone === "dim" || zone === column || zone === level ||
    zone === level + (column === "left" ? "Left" : "Right");
}

function frontIntensity(state, column, level) {
  const channels = state.frontChannels ?? state.scene?.front;
  if (channels) {
    const index = column === "left" ? {upper: 0, lower: 1, center: 2}[level] :
      {upper: 4, lower: 5, center: 3}[level];
    return channels[index] ? .64 : 0;
  }
  const mode = state.front?.value;
  let amount = mode && inLightZone(mode, column, level) ? (mode === "dim" ? .18 : .64) : 0;
  const effect = state.effect;
  if (!effect || !inLightZone(effect.zone, column, level)) return amount;
  if (effect.value === "blackout") return 0;
  if (effect.value === "flow") {
    const offset = (column === "left" ? 0 : Math.PI) + (level === "upper" ? 0 : Math.PI / 2);
    return .14 + .52 * (.5 + .5 * Math.cos(state.phase * Math.PI / 2 + offset));
  }
  const beatsPerFlash = effect.value === "slow" ? 4 : 1;
  const rate = Math.min(2, (project.lighting.bpm ?? 120) / 60 / beatsPerFlash);
  const elapsed = state.phase * 60 / (project.lighting.bpm ?? 120);
  return (elapsed * rate) % 1 < .5 ? .72 : 0;
}

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function defaultTrussZ(stage) {
  return stage.preset === "ntu" ? -stage.depth / 2 : defaultTruss.z;
}

function trussPosition(stage, z) {
  const edge = stage.depth / 2;
  return clamp(z, -edge - (stage.preset === "ntu" ? 8 : 0), edge);
}

function radius(value) {
  return clamp(finiteOr(value, 0), 0, 10);
}

function defaultPropBounds(type) {
  const [horizontal, vertical] = propPreviewRadii[type];
  return {type, horizontal, vertical};
}

function readPropBounds(prop) {
  const type = Object.hasOwn(propTypes, prop?.type) ? prop.type : "none";
  if (!prop?.custom && !prop?.horizontal && !prop?.vertical) return defaultPropBounds(type);
  return {type, horizontal: radius(prop.horizontal), vertical: radius(prop.vertical), custom: true};
}

function readBoundsCues(cues) {
  const byTime = new Map();
  for (const cue of Array.isArray(cues) ? cues : []) {
    if (!Number.isFinite(cue?.time) || cue.time < 0 || cue.time > maxTime) continue;
    byTime.set(cue.time, {time: cue.time, horizontal: cue.horizontal !== false, vertical: cue.vertical !== false});
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

function boundsAt(dancer, at = time) {
  return dancer.boundsCues?.findLast(cue => cue.time <= at) ?? {horizontal: true, vertical: true};
}

function bounded({x, z, angle}, stage = project.stage) {
  const limit = stage.width / 2 + (stage.preset === "ntu" ? 2.5 : 0);
  return {x: round(clamp(x, -limit, limit)),
    z: round(clamp(z, -stage.depth / 2, stage.depth / 2)), angle: ((angle % 360) + 360) % 360};
}

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(project)); }
  catch { el("status").textContent = "瀏覽器無法自動儲存這個專案。"; }
}

function tierEnd(tier, stage = project.stage, side = false) {
  const {depth, steps, sideSteps, run, lower, preset} = stage;
  if (tier === 0) return depth / 2;
  if (preset === "ntu") {
    const tread = side ? run * steps / Math.max(1, sideSteps - 1) : run;
    return depth / 2 - lower - (tier - 1) * tread;
  }
  return -depth / 2 + (steps - tier + 1) * depth * .52 / (steps + 1);
}

function stageLanes(stage) {
  const edge = stage.width / 2;
  if (stage.preset !== "ntu" || !stage.steps) return [{left: -edge, right: edge, side: false}];
  const inner = edge - stage.sideWidth;
  return [{left: -edge, right: -inner, side: true}, {left: -inner, right: inner, side: false},
    {left: inner, right: edge, side: true}];
}

function laneLevels(lane) {
  const {steps, rise, sideSteps, preset} = project.stage;
  if (preset !== "ntu") return [steps, rise];
  return lane.side ? [sideSteps, topPlatformHeight() / sideSteps] : [steps + 1, rise];
}

function topPlatformHeight() {
  const {steps, rise, preset} = project.stage;
  return (steps + (preset === "ntu" ? .5 : 0)) * rise;
}

function tierHeight(tier, lane, rise) {
  const {preset, steps} = project.stage;
  const halfRiser = preset === "ntu" && !lane.side && tier > steps;
  return (tier - (halfRiser ? .5 : 0)) * rise;
}

function heightAt(z, x = 0) {
  const stage = project.stage;
  if (Math.abs(x) > stage.width / 2 || Math.abs(z) > stage.depth / 2) return 0;
  const lane = stageLanes(stage).find(({left, right}) => x >= left && x <= right);
  const [steps, rise] = laneLevels(lane);
  for (let tier = steps; tier > 0; tier--) {
    if (z < tierEnd(tier, stage, lane.side)) return tierHeight(tier, lane, rise);
  }
  return 0;
}

function waitingZones(stage) {
  if (stage.preset !== "ntu") return [];
  const edge = stage.width / 2;
  const front = stage.depth / 2 - stage.lower;
  return [
    {left: -edge - 2.5, right: -edge, front, label: "畫面左候位", fill: "#373451", stroke: "#bea9ef"},
    {left: edge, right: edge + 2.5, front, label: "畫面右候位", fill: "#373451", stroke: "#bea9ef"}
  ];
}

function sideZones(stage) {
  if (stage.preset !== "ntu" || !stage.zones) return [];
  const edge = stage.width / 2;
  const width = 2.5;
  const front = stage.depth / 2;
  return [
    {left: -edge - width, right: -edge, front, depth: stage.lower, label: "左滅火區", fill: "#344b43", stroke: "#81c2a5"},
    {left: edge, right: edge + width, front, depth: stage.lower, label: "右滅火區", fill: "#344b43", stroke: "#81c2a5"},
    {left: edge + width, right: edge + width + 6, front, depth: 5, label: "預熱區", fill: "#584133", stroke: "#f1bb83"}
  ];
}

function posesAt(at) {
  const right = project.frames.findIndex(frame => frame.time >= at);
  if (right < 0) return project.frames.at(-1).poses;
  if (right === 0 || project.frames[right].time === at) return project.frames[right].poses;
  const start = project.frames[right - 1];
  const end = project.frames[right];
  const interval = clipWindow(start, end);
  if (at <= interval.start) return start.poses;
  if (at >= interval.end) return end.poses;
  const routeAt = mapTime(at, interval.start, interval.end, start.time, end.time);
  return Object.fromEntries(project.dancers.map(dancer => {
    const points = segmentPoints(dancer, start, end);
    const index = points.findIndex(point => point.time >= routeAt);
    const t = (routeAt - points[index - 1].time) / (points[index].time - points[index - 1].time);
    return [dancer.id, routePose(points, index, t, dancer.routeShape === "curve")];
  }));
}

function mapTime(at, before, after, start, end) {
  return start + (end - start) * (at - before) / (after - before);
}

function clipWindow(start, end) {
  const from = clamp(start.clip?.start ?? start.time, start.time, end.time);
  return {start: from < end.time ? from : start.time, end: end.time};
}

function segmentPoints({id, route = []}, start, end) {
  return [{...start.poses[id], time: start.time},
    ...route.filter(point => point.time > start.time && point.time < end.time),
    {...end.poses[id], time: end.time}];
}

function routePose(points, index, t, curved) {
  const a = points[index - 1], b = points[index];
  const before = points[index - 2] ?? a, after = points[index + 1] ?? b;
  const control = points.length === 3 ? points[1].control : undefined;
  const first = points[0], last = points.at(-1);
  const progress = (a.time + (b.time - a.time) * t - first.time) / (last.time - first.time);
  const coordinate = axis => {
    if (control) {
      return (1 - progress) ** 2 * first[axis] + 2 * (1 - progress) * progress * control[axis] +
        progress ** 2 * last[axis];
    }
    const delta = b[axis] - a[axis];
    const straight = a[axis] + delta * t;
    if (!curved || points.length < 3 || (a.x === b.x && a.z === b.z)) return straight;
    const m1 = before === a ? delta : (b[axis] - before[axis]) / 2;
    const m2 = after === b ? delta : (after[axis] - a[axis]) / 2;
    return straight + t * (1 - t) * ((1 - t) * (m1 - delta) + t * (delta - m2));
  };
  const {width, depth, preset} = project.stage;
  const edge = width / 2 + (preset === "ntu" ? 2.5 : 0);
  const turn = (b.angle - a.angle + 540) % 360 - 180;
  return {x: clamp(coordinate("x"), -edge, edge), z: clamp(coordinate("z"), -depth / 2, depth / 2),
    angle: a.angle + turn * t};
}

function setBend(dancer, [start, end], control) {
  const a = start.poses[dancer.id], b = end.poses[dancer.id];
  const point = {time: (start.time + end.time) / 2, x: (a.x + 2 * control.x + b.x) / 4,
    z: (a.z + 2 * control.z + b.z) / 4, angle: a.angle, control};
  dancer.route = [...(dancer.route ?? []).filter(item => item.time <= start.time || item.time >= end.time), point]
    .sort((left, right) => left.time - right.time);
}

function currentFrame() {
  time = round(time);
  let frame = project.frames.find(item => item.time === time);
  if (!frame) {
    frame = {time, poses: structuredClone(posesAt(time))};
    project.frames.push(frame);
    project.frames.sort((a, b) => a.time - b.time);
    for (const dancer of project.dancers) dancer.route = (dancer.route ?? []).filter(point => point.time !== time);
  }
  return frame;
}

function activeSegment() {
  const frames = project.frames;
  let right = frames.findIndex(frame => frame.time > time);
  if (right < 0 && time === frames.at(-1).time) right = frames.length - 1;
  return right > 0 ? [frames[right - 1], frames[right]] : [];
}

function canPlaceRoute(at) {
  const right = project.frames.findIndex(frame => frame.time > at);
  if (right <= 0) return false;
  const window = clipWindow(project.frames[right - 1], project.frames[right]);
  return at > window.start && at < window.end;
}

function waypointTime(at, display = false) {
  const right = project.frames.findIndex(frame => frame.time > at);
  if (right <= 0) return at;
  const start = project.frames[right - 1], end = project.frames[right];
  const window = clipWindow(start, end);
  return display ? mapTime(at, start.time, end.time, window.start, window.end) :
    mapTime(at, window.start, window.end, start.time, end.time);
}

function setRoute(dancer, at, {x, z, angle}) {
  const points = (dancer.route ?? []).filter(point => Math.abs(point.time - at) > 1e-7);
  points.push({time: at, x, z, angle});
  dancer.route = points.sort((a, b) => a.time - b.time);
}

function editPose(id, pose) {
  const dancer = project.dancers.find(dancer => dancer.id === id);
  const at = dancer.route?.some(point => Math.abs(waypointTime(point.time, true) - time) < 1e-7) ? time : round(time);
  if (routeMode && !project.frames.some(frame => frame.time === at)) {
    if (!canPlaceRoute(at)) {
      el("status").textContent = "先儲存前後兩個隊形，再到兩個隊形之間拖曳舞者。";
      return false;
    }
    setRoute(dancer, waypointTime(at), bounded(pose));
  } else {
    currentFrame().poses[id] = bounded(pose);
  }
  return true;
}

function camera() {
  const yaw = topView || audienceView ? 0 : angle;
  const pitch = topView ? Math.PI / 2 : audienceView ? .13 : elevation;
  const {width, depth} = project.stage;
  const ntu = project.stage.preset === "ntu";
  const rearDepth = project.truss.on ? Math.max(0, -project.truss.z - depth / 2) : 0;
  const sideMargin = ntu ? 2.5 : 0;
  const top = topPlatformHeight();
  const c = {cos: Math.cos(yaw), sin: Math.sin(yaw), up: Math.sin(pitch),
    tilt: Math.cos(pitch), scale: 1, cx: 0, cy: 0, focusZ: 0, focusX: 0};
  const center = projectPoint(0, top / 2, 0, c);
  let maxX = 0, maxY = 0;
  for (const x of [-width / 2 - sideMargin, width / 2 + sideMargin]) {
    for (const z of [-depth / 2 - rearDepth, depth / 2]) {
      for (const height of [0, top + (project.truss.on ? 3 : dancerHeight)]) {
        const [sx, sy] = projectPoint(x, height, z, c);
        maxX = Math.max(maxX, Math.abs(sx - center[0]));
        maxY = Math.max(maxY, Math.abs(sy - center[1]));
      }
    }
  }
  c.scale = Math.max(.001, Math.min(viewWidth * .46 / Math.max(maxX, 1),
    viewHeight * .45 / Math.max(maxY, 1)) * (presenting ? 1 : zoom));
  c.cx = viewWidth / 2 - center[0] * c.scale + (presenting ? 0 : viewPan.x);
  c.cy = viewHeight / 2 - center[1] * c.scale + (presenting ? 0 : viewPan.y);
  return c;
}

function projectPoint(x, y, z, c) {
  x -= c.focusX;
  z -= c.focusZ;
  const across = x * c.cos - z * c.sin;
  const forward = x * c.sin + z * c.cos;
  return [c.cx + across * c.scale, c.cy + (forward * c.up - y * c.tilt) * c.scale,
    forward * c.tilt + y * c.up];
}

function polygon(points, color, stroke) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function draw() {
  const c = camera();
  const lighting = lightingAt(time);
  const stage = project.stage;
  const {depth} = stage;
  const d = depth / 2;
  const p = (x, y, z) => projectPoint(x, y, z, c);
  ctx.clearRect(0, 0, viewWidth, viewHeight);
  if (stage.preset === "ntu") drawFrontAreas(p);
  for (const zone of [...sideZones(stage), ...waitingZones(stage)]) {
    const {left, right, front, depth: zoneDepth = 2, label, fill, stroke} = zone;
    polygon([p(left, 0, front - zoneDepth), p(right, 0, front - zoneDepth), p(right, 0, front), p(left, 0, front)], fill, stroke);
    const [x, y] = p((left + right) / 2, 0, front - zoneDepth / 2);
    ctx.font = "600 12px system-ui";
    ctx.textAlign = "center";
    ctx.fillStyle = stroke;
    ctx.fillText(label, x, y + 6);
  }
  const surfaces = [];
  for (const lane of stageLanes(stage)) {
    const {left, right, side} = lane;
    const [count, rise] = laneLevels(lane);
    let z = -d;
    for (let tier = count; tier >= 0; tier--) {
      const y = tierHeight(tier, lane, rise);
      const next = tierEnd(tier, stage, side);
      const lower = tier ? tierHeight(tier - 1, lane, rise) : -.26;
      const edge = c.sin * c.tilt < 0 ? left : right;
      const facesFront = c.cos * c.tilt >= 0;
      surfaces.push({points: [p(left, y, z), p(right, y, z), p(right, y, next), p(left, y, next)],
        color: side && tier > 0 && tier < count ? "#4b4b6a" : tier % 2 ? "#424962" : "#343c55",
        deck: {z, next, y, left, right, level: tier === count && count ? "upper" : tier === 0 ? "lower" : "center"}});
      if (facesFront) {
        surfaces.push({points: [p(left, y, next), p(right, y, next), p(right, lower, next), p(left, lower, next)], color: "#272e45"});
      } else if (tier === count) {
        surfaces.push({points: [p(left, y, z), p(right, y, z), p(right, -.26, z), p(left, -.26, z)], color: "#272e45"});
      }
      if (edge === -stage.width / 2 || edge === stage.width / 2) {
        surfaces.push({points: [p(edge, y, z), p(edge, y, next), p(edge, -.26, next), p(edge, -.26, z)], color: "#202638"});
      }
      z = next;
    }
  }
  const pose = posesAt(time);
  const entries = surfaces.map(surface => ({
    ...surface, depth: surface.points.reduce((sum, point) => sum + point[2], 0) / 4
  }));
  entries.sort((a, b) => a.depth - b.depth);
  hits = [];
  for (const item of entries) {
      polygon(item.points, item.color, "#69738c");
      if (item.deck) {
        const {z, next, y, left, right} = item.deck;
        drawLight(item.points, y, p, lighting.back);
        drawFrontLight(item.deck, p, lighting, pose);
        ctx.strokeStyle = "#ffffff15";
        ctx.beginPath();
        for (let x = Math.ceil(left); x < right; x++) {
          ctx.moveTo(...p(x, y, z).slice(0, 2));
          ctx.lineTo(...p(x, y, next).slice(0, 2));
        }
        for (let row = Math.ceil(z); row < next; row++) {
          ctx.moveTo(...p(left, y, row).slice(0, 2));
          ctx.lineTo(...p(right, y, row).slice(0, 2));
        }
        ctx.stroke();
      }
  }
  drawTruss(p, c, lighting.back);
  if (stage.preset === "ntu") drawSideLights(p, c, lighting, pose);
  if (!presenting) {
    drawRoute(p);
    drawAlignment(p);
  }
  const figures = project.dancers.map(dancer => {
    const position = pose[dancer.id];
    const feet = p(position.x, heightAt(position.z, position.x), position.z);
    return {dancer, position, feet};
  }).sort((a, b) => a.feet[2] - b.feet[2]);
  const alerts = collisionDancers(figures);
  for (const figure of figures) drawDancer(figure, c, alerts.get(figure.dancer.id));
  const audience = p(0, 0, d + depth * .12);
  if (stage.preset !== "ntu") {
    ctx.fillStyle = "#aeb7cd";
    ctx.font = "12px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("觀眾席", audience[0], audience[1] + 18);
  }
}

function drawFrontAreas(p) {
  const {width, depth} = project.stage;
  const edge = width / 2;
  const stageFront = depth / 2;
  const start = stageFront + filmingGap;
  const boundary = start + filmingDepth;
  const end = boundary + audienceDepth;
  const quad = (left, right, near, far, fill, stroke) =>
    polygon([p(left, 0, near), p(right, 0, near), p(right, 0, far), p(left, 0, far)], fill, stroke);
  quad(-edge, edge, stageFront, start, "#2a2f3b", "#465064");
  quad(-edge, edge, boundary, end, "#202737", "#61708b");
  const tiles = Math.ceil(width / 1.2);
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < tiles; column++) {
      const left = -edge + column * width / tiles;
      quad(left, left + width / tiles, start + row, start + row + 1,
        (row + column) % 2 ? "#394151" : "#515967");
    }
  }
  ctx.font = "600 13px system-ui";
  ctx.textAlign = "center";
  ctx.fillStyle = "#e5eaf6";
  for (const [label, z, offset] of [
    ["攝影區", start + filmingDepth / 2, -3],
    ["觀眾席", boundary + audienceDepth * .62, 8]
  ]) {
    const [x, y] = p(0, 0, z);
    ctx.fillText(label, x, y + offset);
  }
}

function drawSideLights(p, c, lighting, poses) {
  const {width, depth} = project.stage;
  const z = depth / 2 + filmingGap + filmingDepth * .75;
  ctx.save();
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - .3);
    const left = x - .115, right = x + .115;
    ctx.beginPath();
    for (const edge of [left, right]) {
      ctx.moveTo(...p(edge, 0, z).slice(0, 2));
      ctx.lineTo(...p(edge, 2.6, z).slice(0, 2));
    }
    for (let level = 0; level < 8; level++) {
      ctx.moveTo(...p(level % 2 ? right : left, level * .325, z).slice(0, 2));
      ctx.lineTo(...p(level % 2 ? left : right, (level + 1) * .325, z).slice(0, 2));
    }
    ctx.strokeStyle = "#a7b2c7";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const column = side === -1 ? "left" : "right";
    const solo = lighting.front?.value === "solo" ? poses[lighting.front.dancer] : undefined;
    const soloColumn = solo?.x < 0 ? "left" : "right";
    const lowerZ = depth / 2 - project.stage.lower;
    const upperZ = tierEnd(project.stage.steps + 1);
    const soloLevel = solo && (solo.z < upperZ ? "upper" : solo.z >= lowerZ ? "lower" : "center");
    const fixtures = [["upper", side * width * .25, (-depth / 2 + upperZ) / 2],
      ["center", 0, (upperZ + lowerZ) / 2], ["lower", side * width * .25, (lowerZ + depth / 2) / 2]];
    fixtures.forEach(([level, tx, tz], index) => {
      const mount = p(x + (index - 1) * .36, 2.6, z);
      const blocked = lighting.effect?.value === "blackout" && inLightZone(lighting.effect.zone, column, level);
      const follows = solo && !blocked && column === soloColumn && level === soloLevel;
      const amount = Math.max(frontIntensity(lighting, column, level), follows ? .78 : 0);
      const aimX = follows ? solo.x : tx;
      const aimZ = follows ? solo.z : tz;
      const y = heightAt(aimZ, aimX);
      if (amount && !topView) {
        const [ex, ey] = p(aimX, y, aimZ);
        const gradient = ctx.createLinearGradient(mount[0], mount[1], ex, ey);
        gradient.addColorStop(0, "#fff2cc99");
        gradient.addColorStop(1, "#fff2cc00");
        ctx.globalAlpha = amount * .6;
        polygon([mount, p(aimX - .75, y, aimZ), p(aimX + .75, y, aimZ)], gradient);
        ctx.globalAlpha = 1;
      }
      const size = Math.max(2.5, c.scale * .11);
      ctx.fillStyle = "#212836";
      ctx.fillRect(mount[0] - size, mount[1] - size, size * 2, size * 2);
      ctx.fillStyle = amount ? "#fff2cc" : "#758198";
      ctx.fillRect(mount[0] - size * .6, mount[1] - size * .6, size * 1.2, size * 1.2);
    });
  }
  ctx.restore();
}

function drawRoute(p) {
  routeHits = [];
  const dancer = project.dancers.find(({id}) => id === selected);
  if (!dancer || (!routeMode && !dancer.route?.length)) return;
  const groundPoint = ({x, z}) => p(x, heightAt(z, x) + .025, z);
  ctx.save();
  ctx.strokeStyle = dancer.color;
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(...groundPoint(project.frames[0].poses[dancer.id]).slice(0, 2));
  for (let frame = 1; frame < project.frames.length; frame++) {
    const points = segmentPoints(dancer, project.frames[frame - 1], project.frames[frame]);
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1], b = points[index];
      const samples = Math.max(16, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 8));
      for (let i = 1; i <= samples; i++) {
        const [x, y] = groundPoint(routePose(points, index, i / samples, dancer.routeShape === "curve"));
        ctx.lineTo(x, y);
      }
    }
  }
  ctx.stroke();
  if (drag?.stroke?.length) {
    ctx.setLineDash([]);
    ctx.strokeStyle = "#fff";
    ctx.beginPath();
    const [firstX, firstY] = groundPoint(drag.stroke[0]);
    ctx.moveTo(firstX, firstY);
    for (const point of drag.stroke.slice(1)) ctx.lineTo(...groundPoint(point).slice(0, 2));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (bendMode) {
    const [start, end] = activeSegment();
    const control = start && segmentPoints(dancer, start, end).find(point => point.control)?.control;
    if (control) {
      const handle = groundPoint(control);
      ctx.beginPath();
      ctx.moveTo(...groundPoint(start.poses[dancer.id]).slice(0, 2));
      ctx.lineTo(...handle.slice(0, 2));
      ctx.lineTo(...groundPoint(end.poses[dancer.id]).slice(0, 2));
      ctx.strokeStyle = "#aeb8cf";
      ctx.setLineDash([2, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(handle[0], handle[1], 7, 0, Math.PI * 2);
      ctx.fillStyle = "#f9c876";
      ctx.fill();
    }
  }
  for (const point of dancer.route ?? []) {
    const [x, y] = groundPoint(point);
    const at = waypointTime(point.time, true);
    routeHits.push({x, y, time: at});
    polygon([[x, y - 5], [x + 5, y], [x, y + 5], [x - 5, y]], dancer.color, "#222439");
    ctx.font = "11px system-ui";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ececf4";
    ctx.fillText(round(at) + "s", x, y - 9);
  }
  ctx.restore();
}

function drawAlignment(p) {
  if (!alignment.length && !gridSnap) return;
  const stage = project.stage;
  ctx.save();
  ctx.strokeStyle = "#75f5e2";
  ctx.fillStyle = "#75f5e2";
  ctx.lineWidth = 1.5;
  ctx.font = "600 12px system-ui";
  ctx.textAlign = "center";
  ctx.setLineDash([5, 4]);
  for (const {axis, value} of alignment) {
    const extent = axis === "x" ? stage.depth / 2 : stage.width / 2 + (stage.preset === "ntu" ? 2.5 : 0);
    const point = offset => {
      const x = axis === "x" ? value : offset;
      const z = axis === "z" ? value : offset;
      return p(x, heightAt(z, x) + .035, z);
    };
    ctx.beginPath();
    ctx.moveTo(...point(-extent).slice(0, 2));
    for (let i = 1; i <= 64; i++) ctx.lineTo(...point(extent * (i / 32 - 1)).slice(0, 2));
    ctx.stroke();
    const [x, y] = point(extent);
    ctx.fillText(axis === "x" ? "左右對齊" : "前後對齊", x, y - 7);
  }
  if (gridSnap) {
    const {x, z} = gridSnap;
    const [sx, sy] = p(x, heightAt(z, x) + .025, z);
    ctx.setLineDash([]);
    ctx.strokeStyle = "#f9c876";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#f9c876";
    ctx.fillText("格點", sx + 26, sy + 4);
  }
  ctx.restore();
}

function drawTruss(p, c, light) {
  const {on, z} = project.truss;
  if (!on) return;
  const base = heightAt(z, 0);
  const top = base + 3;
  const [start, end] = [-2.5, 2.5];
  const stroke = (points, color, thickness) => {
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.stroke();
  };
  ctx.save();
  const mounts = washMounts(light);
  if (light.on && light.intensity && !topView) {
    ctx.globalAlpha = .09 * light.intensity / 100 * (light.level ?? 1);
    for (const [index, mount] of mounts.entries()) {
      const color = lampColor(light, index);
      if (color === "#000000") continue;
      const targetX = light.x + mount;
      const y = heightAt(light.z, targetX);
      polygon([p(mount, top - .4, z), p(targetX - light.radius, y, light.z),
        p(targetX + light.radius, y, light.z)], color);
    }
    ctx.globalAlpha = 1;
  }
  for (const x of [start, end]) {
    stroke([p(x, heightAt(z, x), z), p(x, top, z)], "#acb5ca", Math.max(2, c.scale * .12));
  }
  for (const y of [top, top - .21]) stroke([p(start, y, z), p(end, y, z)], "#bbc4d7", 2);
  for (let panel = 0; panel < 10; panel++) {
    const x = start + panel * .5;
    stroke([p(x, panel % 2 ? top - .21 : top, z), p(x + .5, panel % 2 ? top : top - .21, z)], "#8a96ad", 1);
  }
  for (const [index, mount] of mounts.entries()) {
    const [x, y] = p(mount, top - .32, z);
    const radius = Math.max(3, c.scale * .13);
    stroke([p(mount, top - .21, z), [x, y]], "#9aabc1", 2);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#212836";
    ctx.fill();
    ctx.strokeStyle = "#8493ad";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, radius * .57, 0, Math.PI * 2);
    const color = lampColor(light, index);
    const lit = light.on && light.intensity && color !== "#000000";
    ctx.fillStyle = lit ? color : "#758198";
    ctx.globalAlpha = lit ? light.level ?? 1 : 1;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function washMounts({count}) {
  return Array.from({length: count}, (_, i) => -2 + 4 * i / (count - 1));
}

function lampColor(light, index) {
  if (light.flow !== undefined && index !== light.flow) return "#000000";
  return light.colors?.[index] ?? light.color;
}

function drawLight(points, height, p, light) {
  if (!light.on || !light.intensity) return;
  ctx.save();
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.clip();
  const lampPositions = project.truss.on ? washMounts(light) : [0];
  ctx.globalAlpha = (light.colors ? .27 : project.truss.on ? .12 : .48) * light.intensity / 100 * (light.level ?? 1);
  for (const [index, mount] of lampPositions.entries()) {
    const color = lampColor(light, index);
    if (color === "#000000") continue;
    polygon(Array.from({length: 48}, (_, i) => {
      const a = i / 48 * Math.PI * 2;
      return p(light.x + mount + light.radius * Math.cos(a), height, light.z + light.radius * Math.sin(a));
    }), color);
  }
  ctx.restore();
}

function drawFrontLight({left, right, z, next, y, level}, p, lighting, poses) {
  ctx.save();
  const solo = lighting.front?.value === "solo" ? poses[lighting.front.dancer] : undefined;
  for (const [column, lo, hi] of [["left", left, Math.min(right, 0)], ["right", Math.max(left, 0), right]]) {
    if (hi <= lo) continue;
    const amount = frontIntensity(lighting, column, level);
    const points = [p(lo, y, z), p(hi, y, z), p(hi, y, next), p(lo, y, next)];
    ctx.globalAlpha = amount * .63;
    if (amount) polygon(points, "#fff0c7");
    if (solo) {
      const blocked = lighting.effect?.value === "blackout" && inLightZone(lighting.effect.zone, column, level);
      if (blocked) continue;
      ctx.save();
      ctx.beginPath();
      points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.clip();
      ctx.globalAlpha = .55;
      polygon(Array.from({length: 32}, (_, i) => {
        const a = i * Math.PI / 16;
        return p(solo.x + 1.1 * Math.cos(a), y, solo.z + 1.1 * Math.sin(a));
      }), "#fff5e0");
      ctx.restore();
    }
  }
  ctx.restore();
}

function collisionVolumes(dancer, {x, z, angle}, at) {
  const ground = heightAt(z, x);
  const {horizontal, vertical} = readPropBounds(dancer.prop);
  const flags = boundsAt(dancer, at);
  const center = [x, z];
  const volumes = [{kind: "body", a: center, b: center, radius: bodyPreviewRadius, bottom: ground, top: ground + dancerHeight}];
  if (flags.horizontal && horizontal) {
    volumes.push({kind: "horizontal", a: center, b: center, radius: horizontal, bottom: ground + .88, top: ground + 1.12});
  }
  if (flags.vertical && vertical) {
    const heading = angle * Math.PI / 180;
    const dx = vertical * Math.cos(heading), dz = vertical * Math.sin(heading);
    volumes.push({kind: "vertical", a: [x - dx, z + dz], b: [x + dx, z - dz], radius: .08,
      bottom: ground + 1 - vertical, top: ground + 1 + vertical});
  }
  return volumes;
}

function pointToSegment(point, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const length = dx * dx + dz * dz;
  const fraction = length ? clamp(((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / length, 0, 1) : 0;
  return Math.hypot(point[0] - a[0] - fraction * dx, point[1] - a[1] - fraction * dz);
}

function segmentsNear(first, second) {
  const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  if (cross(first.a, first.b, second.a) * cross(first.a, first.b, second.b) < 0 &&
      cross(second.a, second.b, first.a) * cross(second.a, second.b, first.b) < 0) return true;
  return Math.min(pointToSegment(first.a, second.a, second.b), pointToSegment(first.b, second.a, second.b),
    pointToSegment(second.a, first.a, first.b), pointToSegment(second.b, first.a, first.b)) <= first.radius + second.radius;
}

function collisionDancers(figures, at = time) {
  const flagged = new Map();
  if (!project.showPropBounds) return flagged;
  const entries = figures.map(({dancer, position}) => ({dancer, volumes: collisionVolumes(dancer, position, at)}));
  const flag = (id, kind) => {
    if (kind === "body") return;
    if (!flagged.has(id)) flagged.set(id, new Set());
    flagged.get(id).add(kind);
  };
  for (let i = 0; i < entries.length; i++) {
    const a = entries[i];
    for (let j = i + 1; j < entries.length; j++) {
      const b = entries[j];
      for (const first of a.volumes) {
        for (const second of b.volumes) {
          if (first.kind === "body" && second.kind === "body") continue;
          if (first.bottom <= second.top && second.bottom <= first.top && segmentsNear(first, second)) {
            flag(a.dancer.id, first.kind);
            flag(b.dancer.id, second.kind);
          }
        }
      }
    }
  }
  return flagged;
}

function drawProp(dancer, position, c, alerts) {
  const {horizontal, vertical} = readPropBounds(dancer.prop);
  if (!project.showPropBounds || (!horizontal && !vertical)) return;
  const flags = boundsAt(dancer);
  const {x, z, angle} = position;
  const y = heightAt(z, x) + 1;
  const heading = angle * Math.PI / 180;
  const circle = (r, upright) => Array.from({length: 48}, (_, i) => {
    const a = i / 48 * Math.PI * 2;
    const across = r * Math.cos(a);
    const delta = r * Math.sin(a);
    return upright
      ? projectPoint(x + across * Math.cos(heading), y + delta, z - across * Math.sin(heading), c)
      : projectPoint(x + across, y, z + delta, c);
  });
  ctx.save();
  if (flags.horizontal && horizontal) {
    const alert = alerts?.has("horizontal");
    ctx.setLineDash([6, 3]);
    polygon(circle(horizontal, false), alert ? "#ff485f30" : "#f6b86e22", alert ? collisionColor : "#f6b86e");
  }
  if (flags.vertical && vertical) {
    const alert = alerts?.has("vertical");
    const color = alert ? collisionColor : "#6be7ff";
    ctx.setLineDash([2, 4]);
    if (topView) {
      const dx = vertical * Math.cos(heading), dz = vertical * Math.sin(heading);
      const a = projectPoint(x - dx, y, z + dz, c), b = projectPoint(x + dx, y, z - dz, c);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = color;
      ctx.stroke();
    } else polygon(circle(vertical, true), alert ? "#ff485f30" : "#6be7ff20", color);
  }
  ctx.restore();
}

function drawHeldProp(type, position, ground, c) {
  if (!type || type === "none") return;
  const angle = position.angle * Math.PI / 180;
  const at = (side, height, forward = .16) => projectPoint(
    position.x + Math.cos(angle) * side + Math.sin(angle) * forward, ground + height,
    position.z - Math.sin(angle) * side + Math.cos(angle) * forward, c);
  const line = (a, b, color, width) => {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const dot = (point, radius, color) => {
    ctx.beginPath();
    ctx.arc(point[0], point[1], Math.max(2.5, c.scale * radius), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  const tip = "#ffca74";
  ctx.save();
  ctx.lineCap = "round";
  if (type === "dragon") {
    const a = at(-1, .72), b = at(1, .72);
    line(a, b, "#e1deed", 2.5);
    for (const side of [-1, 1]) {
      for (const height of [.55, .72, .89]) dot(at(side, height), .11, tip);
    }
  } else {
    const single = type.startsWith("single");
    for (const side of single ? [1] : [-1, 1]) {
      const hand = at(side * .29, .72);
      if (type === "doublePoi") {
        const end = at(side * .7, .37);
        line(hand, end, "#dedbea", 1.4);
        dot(end, .125, tip);
      } else if (type === "doubleFan") {
        const ends = [at(side * .43, 1.16), at(side * .62, 1.07), at(side * .76, .92), at(side * .8, .74)];
        polygon([hand, ...ends], "#ffca7455", tip);
        for (const end of ends) {
          line(hand, end, "#e1deed", 1.2);
          dot(end, .06, tip);
        }
      } else {
        const long = type.endsWith("Long");
        const a = at(side * (long ? .68 : .52), long ? 1.4 : 1.06, .32);
        const b = at(side * .16, long ? .08 : .38, -.12);
        line(a, b, "#e1deed", long ? 3 : 2.2);
        dot(a, .08, tip);
        dot(b, .08, tip);
      }
    }
  }
  ctx.restore();
}

function drawChibi(x, y, scale, tilt, color, motion) {
  ctx.save();
  ctx.translate(x, y - scale * motion.lift);
  ctx.rotate(motion.lean);
  ctx.scale(scale * motion.width, scale * tilt * motion.height);
  ctx.fillStyle = color;
  const oval = (x, y, width, height, rotation = 0) => {
    ctx.beginPath();
    ctx.ellipse(x, y, width, height, rotation, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const side of [-1, 1]) {
    oval(side * .126, -.36, .12, .36, -side * .07);
    oval(side * .257, -.86, .087, .27, -side * .32);
  }
  oval(0, -.79, .231, .41);
  oval(0, -(dancerHeight - .29), .31, .29);
  ctx.restore();
}

function drawDancer({dancer, position, feet}, c, alerts) {
  const [x, y] = feet;
  const size = topView ? Math.max(8, c.scale * .24) : c.scale * .302;
  const ground = heightAt(position.z, position.x);
  const tilt = Math.max(.28, c.tilt);
  const headY = topView ? y : y - c.scale * tilt * (dancerHeight - .285);
  const color = dancer.color;
  const isSelected = !presenting && selected === dancer.id;
  const cue = (dancer.actions ?? []).findLast(action => action.time <= time);
  const t = cue ? clamp((time - cue.time) / motionDuration, 0, 1) : 1;
  const pulse = Math.sin(Math.PI * t);
  const motion = {
    lift: cue?.type === "hop" ? .42 * pulse * tilt : 0,
    lean: cue?.type === "sway" ? .22 * Math.sin(2 * Math.PI * t) : 0,
    width: cue?.type === "turn" ? .34 + .66 * Math.abs(Math.cos(2 * Math.PI * t)) : 1,
    height: cue?.type === "nod" ? 1 - .12 * pulse : 1
  };
  drawProp(dancer, position, c, alerts);
  if (topView) {
    drawHeldProp(dancer.prop?.type, position, ground, c);
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = isSelected ? "#fff" : "#121523";
    ctx.lineWidth = isSelected ? 2 : 1;
    ctx.stroke();
  } else {
    if (isSelected) {
      ctx.beginPath();
      ctx.ellipse(x, y, c.scale * .26, c.scale * .17, 0, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    drawChibi(x, y, c.scale, tilt, color, motion);
    if (!presenting) {
      const radians = position.angle * Math.PI / 180;
      const tip = projectPoint(position.x + Math.sin(radians) * .72,
        ground, position.z + Math.cos(radians) * .72, c);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tip[0], tip[1]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    drawHeldProp(dancer.prop?.type, position, ground, c);
  }
  ctx.lineWidth = 1;
  if (project.showNames) {
    ctx.textAlign = "center";
    ctx.font = "600 12px system-ui";
    ctx.fillStyle = "#f7f5ff";
    ctx.fillText(dancer.name, x, headY - (topView ? size : c.scale * tilt * .285) - 5);
  }
  hits.push({id: dancer.id, x, headY, y, radius: Math.max(12, size * 1.4)});
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  viewWidth = rect.width;
  viewHeight = rect.height;
  if (viewWidth <= 0 || viewHeight <= 0) return;
  const ratio = devicePixelRatio || 1;
  canvas.width = Math.round(viewWidth * ratio);
  canvas.height = Math.round(viewHeight * ratio);
  ctx.setTransform(canvas.width / viewWidth, 0, 0, canvas.height / viewHeight, 0, 0);
  draw();
}

function button(caption, action, pressed) {
  const node = document.createElement("button");
  node.textContent = caption;
  if (pressed !== undefined) node.setAttribute("aria-pressed", pressed);
  node.onclick = action;
  return node;
}

function select(id) {
  selected = id;
  updatePanels(false);
  draw();
}

let editingDancer;
function openDancerEditor(dancer) {
  editingDancer = dancer;
  el("dancer-editor-name").value = dancer.name;
  el("dancer-editor-color").value = dancer.color;
  el("dancer-editor").showModal();
  el("dancer-editor-name").select();
}

el("dancer-editor-form").onsubmit = event => {
  event.preventDefault();
  const name = el("dancer-editor-name").value.trim();
  if (!name || !editingDancer) return;
  editingDancer.name = name;
  editingDancer.color = el("dancer-editor-color").value;
  el("dancer-editor").close();
  commit();
};
el("dancer-editor-cancel").onclick = () => el("dancer-editor").close();

function numericField(label, id, value, min, max, step, update) {
  const row = document.createElement("label");
  const input = document.createElement("input");
  input.id = id;
  input.type = "number";
  Object.assign(input, {value, min, max, step});
  row.append(label, input);
  input.onchange = () => {
    if (input.value !== "" && Number.isFinite(input.valueAsNumber)) update(clamp(input.valueAsNumber, min, max));
    else input.value = value;
  };
  return row;
}

function updatePanels(rebuildList = true) {
  const list = el("list");
  if (rebuildList) {
    list.replaceChildren();
    for (const dancer of project.dancers) {
      const entry = button(dancer.name, () => select(dancer.id));
      entry.dataset.dancer = dancer.id;
      entry.title = dancer.name + " · 雙擊編輯姓名與顏色";
      entry.ondblclick = () => openDancerEditor(dancer);
      entry.onkeydown = event => {
        if (event.key === "F2") {
          event.preventDefault();
          openDancerEditor(dancer);
        }
      };
      const dot = document.createElement("i");
      dot.style.background = dancer.color;
      entry.prepend(dot);
      list.append(entry);
    }
  }
  for (const entry of list.children) entry.setAttribute("aria-pressed", entry.dataset.dancer === selected);
  const dancer = project.dancers.find(item => item.id === selected);
  const route = dancer?.route ?? [];
  el("route-list").replaceChildren(...route.map(point =>
    button(round(waypointTime(point.time, true)) + " 秒", () => seek(waypointTime(point.time, true)))));
  el("route-shape").disabled = !dancer;
  el("route-shape").value = dancer?.routeShape ?? "line";
  refreshTime();
  const inspector = el("inspector");
  inspector.replaceChildren();
  if (!dancer) {
    inspector.textContent = "選取舞者以編輯";
    return;
  }
  const stage = project.stage;
  const pose = posesAt(time)[selected];
  const edge = stage.width / 2 + (stage.preset === "ntu" ? 2.5 : 0);
  for (const [key, label, min, max, step] of [
    ["x", "左右 X m", -edge, edge, .1],
    ["z", "前後 Z m", -stage.depth / 2, stage.depth / 2, .1],
    ["angle", "朝向 °", 0, 359, 1]
  ]) {
    inspector.append(numericField(label, "pose-" + key, round(pose[key]), min, max, step, value => {
      stop();
      editPose(selected, {...pose, [key]: value});
      commit();
      el("pose-" + key)?.focus();
    }));
  }
  const height = document.createElement("p");
  height.textContent = "地面高度 " + round(heightAt(pose.z, pose.x)) + " m";
  inspector.append(height);
  for (const zone of waitingZones(stage)) {
    inspector.append(button("移至" + zone.label, () => {
      stop();
      const x = (zone.left + zone.right) / 2;
      const z = zone.front - 1;
      editPose(dancer.id, {x, z, angle: pose.angle});
      commit();
    }));
  }
  for (const [key, type, label] of [["name", "text", "姓名"], ["color", "color", "顏色"]]) {
    const row = document.createElement("label");
    const field = document.createElement("input");
    field.type = type;
    field.value = dancer[key];
    field.maxLength = 40;
    field.onchange = () => {
      if (field.value.trim()) dancer[key] = field.value.trim();
      commit();
    };
    row.append(label, field);
    inspector.append(row);
  }
  const propRow = document.createElement("label");
  const propSelect = document.createElement("select");
  for (const [value, name] of Object.entries(propTypes)) propSelect.add(new Option(name, value));
  const prop = readPropBounds(dancer.prop);
  propSelect.value = prop.type;
  propSelect.onchange = () => {
    dancer.prop = defaultPropBounds(propSelect.value);
    if (propSelect.value !== "none") project.showPropBounds = true;
    commit();
  };
  propRow.append("火舞道具", propSelect);
  inspector.append(propRow);
  for (const [key, label] of [["horizontal", "道具水平半徑 m"], ["vertical", "道具垂直半徑 m"]]) {
    inspector.append(numericField(label, "prop-" + key, prop[key], 0, 10, .05, value => {
      dancer.prop = {...prop, [key]: value, custom: true};
      commit();
      el("prop-" + key)?.focus();
    }));
  }
  if (prop.custom) {
    inspector.append(button("恢復道具預設界線", () => {
      dancer.prop = defaultPropBounds(prop.type);
      commit();
    }));
  }
  const activeBounds = boundsAt(dancer);
  const boundarySettings = document.createElement("fieldset");
  const boundaryLegend = document.createElement("legend");
  boundaryLegend.textContent = "從 " + round(time) + " 秒起啟用界線";
  boundarySettings.append(boundaryLegend);
  for (const [axis, caption] of [["horizontal", "水平 · 橙色長虛線"], ["vertical", "垂直 · 青色短虛線"]]) {
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = activeBounds[axis];
    checkbox.onchange = () => {
      stop();
      const at = round(time);
      const previous = boundsAt(dancer, at);
      dancer.boundsCues = readBoundsCues([...(dancer.boundsCues ?? []),
        {time: at, horizontal: previous.horizontal, vertical: previous.vertical, [axis]: checkbox.checked}]);
      commit();
    };
    label.append(caption, checkbox);
    boundarySettings.append(label);
  }
  for (const cue of dancer.boundsCues ?? []) {
    const caption = round(cue.time) + " 秒 · " + (cue.horizontal && cue.vertical ? "水平＋垂直" :
      cue.horizontal ? "水平" : cue.vertical ? "垂直" : "關閉");
    boundarySettings.append(button(caption, () => seek(cue.time)));
  }
  const at = round(time);
  if (dancer.boundsCues?.some(cue => cue.time === at)) {
    boundarySettings.append(button("移除此秒的界線設定", () => {
      dancer.boundsCues = dancer.boundsCues.filter(cue => cue.time !== at);
      commit();
    }));
  }
  inspector.append(boundarySettings);
  inspector.append(button("刪除舞者", () => {
    stop();
    project.dancers = project.dancers.filter(item => item.id !== dancer.id);
    project.frames.forEach(frame => delete frame.poses[dancer.id]);
    selected = project.dancers[0]?.id;
    commit();
  }));
}

function refreshTime() {
  const duration = audioDuration();
  const caption = time.toFixed(1) + (duration ? " / " + duration.toFixed(1) : "") + " 秒";
  el("time").textContent = caption;
  if (presenting) el("fullscreen-time").textContent = caption;
  const frameIndex = project.frames.findIndex(frame => frame.time === round(time));
  el("removeKey").disabled = playing || frameIndex <= 0;
  el("key").disabled = playing;
  el("copy-frame").disabled = playing || !project.dancers.length;
  el("paste-frame").disabled = playing || !copiedFormation ||
    !project.dancers.some(dancer => Object.hasOwn(copiedFormation, dancer.id));
  const route = project.dancers.find(dancer => dancer.id === selected)?.route;
  el("remove-route").disabled = playing || !route?.some(point => Math.abs(waypointTime(point.time, true) - time) < .005);
  el("hold-dancer").disabled = playing || !selected || !canPlaceRoute(round(time));
  el("arrive-dancer").disabled = el("hold-dancer").disabled;
  const segment = activeSegment();
  el("draw-path").disabled = playing || !selected || !segment.length;
  el("bend-path").disabled = el("draw-path").disabled;
  if (!playing) {
    el("formation-context").textContent = round(time) + " 秒 · " +
      (frameIndex >= 0 ? "隊形 " + (frameIndex + 1) : "尚未儲存隊形");
    el("key").textContent = frameIndex >= 0 ? "更新站位" : "儲存為新隊形";
    el("jump-time").value = round(time);
    el("segment-label").textContent = segment.length ? "目前這段：" + segment[0].time + " → " + segment[1].time + " 秒" : "先儲存兩個隊形";
  }
  updateTrackHeads();
  if (!playing) updateLightDurationEditor();
}

function refreshFrames() {
  const duration = audioDuration();
  const lastFrame = animationEnd();
  timelineLength = duration ? Math.max(time, duration, lastFrame) : Math.min(maxTime, Math.max(time, 20, Math.ceil(lastFrame + 5)));
  renderTracks();
  refreshTime();
}

function trackDuration() {
  return timelineLength;
}

function positionTrackMarker(node, at) {
  const percent = clamp(at / trackDuration() * 100, 0, 100);
  node.style.left = percent + "%";
  node.style.transform = "translateX(-" + percent + "%)";
}

function updateTrackHeads() {
  for (const id of ["light-track", "face-track", "formation-track"]) {
    const lane = el(id);
    for (const node of lane.children) {
      if (node.dataset.head) positionTrackMarker(node, time);
      else if (node.trackCue) node.setAttribute("aria-pressed",
        selectedTrack ? selectedTrack.cue === node.trackCue : Number(node.dataset.time) === time);
    }
  }
}

function editableLightTrack(track) {
  return track === "scenes" || track === "faceScenes" || track === "effect";
}

function lightClipDuration(track, cue) {
  if (track === "effect") return cue.duration;
  return cue.end === undefined ? 0 : cue.end - cue.time;
}

function updateLightDurationEditor() {
  const item = trackSelection();
  const visible = !!item && editableLightTrack(item.track);
  el("light-duration-editor").hidden = !visible;
  if (!visible) return;
  const field = el("selected-light-duration");
  if (document.activeElement !== field) field.value = round(lightClipDuration(item.track, item.cue)) || "";
}

function setLightClipDuration(track, cue, duration) {
  const length = clamp(duration, track === "effect" ? .1 : .01,
    Math.min(maxTime - cue.time, track === "effect" ? 600 : maxTime));
  if (track === "effect") cue.duration = length;
  else cue.end = cue.time + length;
  commit();
  el("status").textContent = "燈光片段時長為 " + round(length) + " 秒。";
}

el("apply-light-duration").onclick = () => {
  const item = trackSelection();
  const seconds = el("selected-light-duration").valueAsNumber;
  if (!item || !editableLightTrack(item.track) || !Number.isFinite(seconds) || seconds <= 0) return;
  setLightClipDuration(item.track, item.cue, seconds);
};

function formationMoveBounds(frame) {
  const index = project.frames.indexOf(frame);
  if (index <= 0) return [0, 0];
  const before = project.frames[index - 1].time, after = project.frames[index + 1]?.time;
  return [Math.min(frame.time, before + .01), after === undefined ? trackDuration() : Math.max(frame.time, after - .01)];
}

function retimeFormation(frame, at) {
  const index = project.frames.indexOf(frame);
  if (index <= 0 || at === frame.time) return;
  const from = frame.time;
  const before = project.frames[index - 1].time;
  const after = project.frames[index + 1]?.time;
  const previous = project.frames[index - 1];
  if (previous.clip) {
    const window = clipWindow(previous, frame);
    previous.clip = {start: mapTime(window.start, before, from, before, at),
      end: mapTime(window.end, before, from, before, at)};
  }
  if (frame.clip && after !== undefined) {
    const window = clipWindow(frame, project.frames[index + 1]);
    frame.clip = {start: mapTime(window.start, from, after, at, after),
      end: mapTime(window.end, from, after, at, after)};
  }
  for (const dancer of project.dancers) {
    for (const point of dancer.route ?? []) {
      if (point.time > before && point.time < from) {
        point.time = before + (at - before) * (point.time - before) / (from - before);
      } else if (after !== undefined && point.time > from && point.time < after) {
        point.time = at + (after - at) * (point.time - from) / (after - from);
      }
    }
  }
  frame.time = at;
}

function setClipWindow(start, end, depart, arrive) {
  const ripple = arrive - end.time;
  if (!(depart >= start.time && arrive - depart >= .009999 &&
        project.frames.at(-1).time + ripple <= maxTime)) return false;
  if (ripple) {
    const boundary = end.time;
    for (const frame of project.frames.slice(project.frames.indexOf(end))) {
      frame.time += ripple;
      if (frame.clip) frame.clip.start += ripple;
    }
    for (const dancer of project.dancers) {
      for (const point of dancer.route ?? []) {
        if (point.time > boundary) point.time += ripple;
        else if (point.time > start.time) point.time = mapTime(point.time, start.time, boundary, start.time, end.time);
      }
    }
  }
  start.clip = {start: depart, end: end.time};
  return true;
}

function showClipEditor() {
  const index = project.frames.indexOf(selectedClip);
  const end = project.frames[index + 1];
  const visible = index >= 0 && !!end;
  el("clip-editor").hidden = !visible;
  if (!visible) return;
  const window = clipWindow(selectedClip, end);
  el("clip-label").textContent = "隊形 " + (index + 1) + " → " + (index + 2) +
    " · " + round(window.end - window.start) + " 秒";
  el("clip-start").value = round(window.start);
  el("clip-end").value = round(window.end);
}

function addMoveClip(lane, start, end, index) {
  const clip = document.createElement("div");
  clip.className = "move-clip";
  const initial = clipWindow(start, end);
  const label = "走位 " + (index + 1) + " → " + (index + 2);
  const position = window => {
    clip.style.left = window.start / trackDuration() * 100 + "%";
    clip.style.width = (window.end - window.start) / trackDuration() * 100 + "%";
    body.textContent = label + " · " + round(window.end - window.start) + "s";
  };
  const select = () => {
    selectedClip = start;
    seek(initial.start);
    showClipEditor();
  };
  const body = button(label, select);
  body.className = "clip-body";
  const left = button("‹", select), right = button("›", select);
  left.setAttribute("aria-label", "拖曳調整走位起點");
  right.setAttribute("aria-label", "拖曳調整下一個隊形的抵達時間");
  clip.append(left, body, right);
  position(initial);
  for (const [node, edge] of [[left, "start"], [body, "body"], [right, "end"]]) {
    node.onpointerdown = event => {
      if (event.button !== 0 || trackDrag) return;
      stop();
      trackDrag = {node, pointer: event.pointerId, startX: event.clientX, window: initial};
      node.setPointerCapture(event.pointerId);
    };
    node.onpointermove = event => {
      if (trackDrag?.node !== node || trackDrag.pointer !== event.pointerId) return;
      const dx = event.clientX - trackDrag.startX;
      if (!trackDrag.moved && Math.abs(dx) < 3) return;
      trackDrag.moved = true;
      const delta = round(dx / Math.max(1, lane.getBoundingClientRect().width) * trackDuration());
      const max = Math.min(trackDuration(), end.time + maxTime - project.frames.at(-1).time);
      let window = {...initial};
      if (edge === "start") window.start = clamp(initial.start + delta, start.time, initial.end - .01);
      if (edge === "end") window.end = clamp(initial.end + delta, initial.start + .01, max);
      if (edge === "body") {
        const shift = clamp(delta, start.time - initial.start, max - initial.end);
        window = {start: initial.start + shift, end: initial.end + shift};
      }
      trackDrag.window = window;
      position(window);
    };
    node.onpointerup = event => {
      if (trackDrag?.node !== node || trackDrag.pointer !== event.pointerId) return;
      const {window, moved} = trackDrag;
      trackDrag = undefined;
      if (!moved) return;
      if (!setClipWindow(start, end, window.start, window.end)) return position(initial);
      selectedClip = start;
      seek(window.start);
      commit();
    };
    node.onlostpointercapture = () => {
      if (trackDrag?.node !== node) return;
      trackDrag = undefined;
      position(initial);
    };
  }
  lane.append(clip);
}

el("apply-clip").onclick = () => {
  const end = project.frames[project.frames.indexOf(selectedClip) + 1];
  const depart = round(el("clip-start").valueAsNumber), arrive = round(el("clip-end").valueAsNumber);
  if (!selectedClip || !end || !setClipWindow(selectedClip, end, depart, arrive)) {
    el("status").textContent = "起點不能早於來源隊形，終點必須晚於起點。";
    return;
  }
  seek(depart);
  commit();
};

function addTrackMarker(lane, cue, label, track) {
  const selectCue = () => {
    selectedTrack = {cue, track};
    seek(cue.time);
  };
  const node = button(label, selectCue, cue.time === time);
  node.trackCue = cue;
  node.dataset.time = cue.time;
  node.title = label + " · " + round(cue.time) + " 秒";
  const isLightClip = editableLightTrack(track);
  const duration = isLightClip ? lightClipDuration(track, cue) : 0;
  const trim = isLightClip && cue.time < maxTime ? button("↔", selectCue) : undefined;
  const position = (at, length = duration) => {
    positionTrackMarker(node, at);
    if (length) {
      node.className = cue.effectOnly ? "light-range effect-overlay" : "light-range";
      node.style.transform = "none";
      node.style.width = length / trackDuration() * 100 + "%";
    }
    if (trim) {
      positionTrackMarker(trim, at + length);
      trim.style.transform = length ? "translateX(-100%)" : "translateX(100%)";
    }
  };
  position(cue.time);
  if (cue.effectOnly && !duration) node.className = "effect-overlay";
  node.onpointerdown = event => {
    if (event.button !== 0 || (track === "formation" && cue.time === 0)) return;
    selectedTrack = {cue, track};
    stop();
    trackDrag = {node, cue, track, startX: event.clientX, pointer: event.pointerId, at: cue.time};
    node.setPointerCapture(event.pointerId);
  };
  node.onpointermove = event => {
    if (trackDrag?.node !== node || trackDrag.pointer !== event.pointerId) return;
    const dx = event.clientX - trackDrag.startX;
    if (!trackDrag.moved && Math.abs(dx) < 4) return;
    trackDrag.moved = true;
    const [min, max] = track === "formation" ? formationMoveBounds(cue) : [0, Math.max(0, trackDuration() - duration)];
    trackDrag.at = clamp(round(cue.time + dx / Math.max(1, lane.getBoundingClientRect().width) * trackDuration()), min, max);
    position(trackDrag.at);
    node.textContent = round(trackDrag.at) + "s";
  };
  node.onpointerup = event => {
    if (trackDrag?.node !== node || trackDrag.pointer !== event.pointerId) return;
    const {at, moved} = trackDrag;
    trackDrag = undefined;
    if (!moved) return;
    node.onclick = null;
    if (track !== "formation" && project.lighting[track].some(item => item !== cue && sameCueSlot(track, cue, item, at))) {
      position(cue.time);
      node.textContent = label;
      node.onclick = selectCue;
      el("status").textContent = "這個秒數已有同類燈光設定。";
      return;
    }
    if (track === "formation") retimeFormation(cue, at);
    else {
      cue.time = at;
      if (duration && track !== "effect") cue.end = at + duration;
      project.lighting[track].sort((a, b) => a.time - b.time);
    }
    seek(at);
    commit();
  };
  node.onlostpointercapture = () => {
    if (trackDrag?.node !== node) return;
    trackDrag = undefined;
    position(cue.time);
    node.textContent = label;
  };
  lane.append(node);
  if (trim) {
    trim.className = cue.effectOnly ? "light-trim effect-overlay" : "light-trim";
    trim.title = "拖曳調整片段時長";
    trim.trackCue = cue;
    trim.dataset.time = cue.time;
    trim.setAttribute("aria-label", trim.title);
    trim.onpointerdown = event => {
      if (event.button !== 0 || trackDrag) return;
      selectedTrack = {cue, track};
      stop();
      trackDrag = {node: trim, pointer: event.pointerId, startX: event.clientX, end: cue.time + duration};
      trim.setPointerCapture(event.pointerId);
    };
    trim.onpointermove = event => {
      if (trackDrag?.node !== trim || trackDrag.pointer !== event.pointerId) return;
      const dx = event.clientX - trackDrag.startX;
      if (!trackDrag.moved && Math.abs(dx) < 3) return;
      trackDrag.moved = true;
      trackDrag.end = clamp(round(cue.time + duration + dx / Math.max(1, lane.getBoundingClientRect().width) * trackDuration()),
        cue.time + (track === "effect" ? .1 : .01), Math.min(maxTime, track === "effect" ? cue.time + 600 : maxTime));
      position(cue.time, trackDrag.end - cue.time);
      node.textContent = "燈光 " + round(trackDrag.end - cue.time) + " 秒";
    };
    trim.onpointerup = event => {
      if (trackDrag?.node !== trim || trackDrag.pointer !== event.pointerId) return;
      const {moved, end} = trackDrag;
      trackDrag = undefined;
      if (!moved) return;
      trim.onclick = null;
      setLightClipDuration(track, cue, end - cue.time);
    };
    trim.onlostpointercapture = () => {
      if (trackDrag?.node !== trim) return;
      trackDrag = undefined;
      position(cue.time);
      node.textContent = label;
    };
    lane.append(trim);
  }
}

function renderTracks() {
  const ruler = el("track-ruler");
  ruler.replaceChildren();
  for (let part = 0; part <= 4; part++) {
    const label = document.createElement("span");
    label.textContent = round(trackDuration() * part / 4) + "s";
    label.style.left = part * 25 + "%";
    ruler.append(label);
  }
  for (const id of ["light-track", "face-track", "formation-track"]) {
    const lane = el(id);
    lane.replaceChildren();
    const line = document.createElement("i");
    line.className = "track-playhead";
    line.dataset.head = "true";
    lane.append(line);
    lane.onclick = event => {
      if (event.target !== lane) return;
      selectedTrack = undefined;
      const rect = lane.getBoundingClientRect();
      seek(round(clamp((event.clientX - rect.left) / rect.width, 0, 1) * trackDuration()));
    };
  }
  for (const track of ["wash", "effect", "front", "scenes"]) {
    for (const cue of project.lighting[track]) {
      const label = track === "scenes" ? lightSceneName(cue) + " " + round(cue.time) +
        (cue.end === undefined ? "s" : "–" + round(cue.end) + "s")
        : lightingOptions[track][cue.value];
      addTrackMarker(el("light-track"), cue, cue.effectOnly ? "效果 · " + label : label, track);
    }
  }
  el("light-track").classList.toggle("has-overlays", project.lighting.scenes.some(cue => cue.effectOnly));
  for (const cue of project.lighting.faceScenes) {
    const label = cue.front.some(Boolean) ? "面光" : "面光全暗";
    addTrackMarker(el("face-track"), cue, label + " " + round(cue.time) + "–" + round(cue.end) + "s", "faceScenes");
  }
  project.frames.forEach((frame, index) => addTrackMarker(el("formation-track"), frame, "隊形 " + (index + 1), "formation"));
  for (let i = 0; i < project.frames.length - 1; i++) {
    addMoveClip(el("formation-track"), project.frames[i], project.frames[i + 1], i);
  }
  showClipEditor();
  updateTrackHeads();
}

function zoomTimeline(scale, clientX) {
  const panel = el("multitrack-panel");
  const grid = el("track-grid");
  const previous = grid.getBoundingClientRect();
  const viewport = panel.getBoundingClientRect();
  const anchor = clientX ?? viewport.left + viewport.width / 2;
  const fraction = clamp((anchor - previous.left) / Math.max(1, previous.width), 0, 1);
  grid.style.width = scale * 100 + "%";
  panel.scrollLeft += fraction * (grid.getBoundingClientRect().width - previous.width);
  el("track-zoom").value = scale;
  el("track-zoom-value").textContent = scale + "×";
}

el("track-zoom").oninput = event => zoomTimeline(Number(event.target.value));
el("multitrack-panel").addEventListener("wheel", event => {
  if (!event.ctrlKey && !event.target.closest("#track-ruler")) return;
  event.preventDefault();
  const scale = Number(el("track-zoom").value) || 1;
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 120 : 1);
  zoomTimeline(round(clamp(scale - delta * .002, 1, 8)), event.clientX);
}, {passive: false});

function animationEnd() {
  const {wash, effect, front, scenes, faceScenes} = project.lighting;
  const effectEnd = effect.at(-1);
  return Math.min(maxTime, Math.max(project.frames.at(-1).time,
    wash.at(-1)?.time ?? 0, front.at(-1)?.time ?? 0, ...scenes.map(cue => cue.end ?? cue.time), ...faceScenes.map(cue => cue.end),
    effectEnd ? effectEnd.time + effectEnd.duration : 0,
    ...project.dancers.map(dancer => Math.max(dancer.actions?.length ? dancer.actions.at(-1).time + motionDuration : 0,
      dancer.boundsCues?.at(-1)?.time ?? 0))));
}

function playbackEnd() {
  const end = Math.max(animationEnd(), audioDuration());
  return end > 0 ? end : trackDuration();
}

function commit() {
  const snapshot = JSON.stringify(project);
  if (snapshot !== committedProject) {
    undoStack.push(committedProject);
    if (undoStack.length > 50) undoStack.shift();
    redoStack.length = 0;
    committedProject = snapshot;
  }
  renderProject();
}

function renderProject() {
  save();
  showDimensions();
  updatePanels();
  refreshFrames();
  draw();
  el("undo-edit").disabled = !undoStack.length;
  el("redo-edit").disabled = !redoStack.length;
}

function restoreHistory(source, destination) {
  if (!source.length) return;
  stop();
  destination.push(committedProject);
  committedProject = source.pop();
  project = JSON.parse(committedProject);
  if (!project.dancers.some(dancer => dancer.id === selected)) selected = project.dancers[0]?.id;
  selectedTrack = undefined;
  selectedClip = undefined;
  resetLightDraft();
  renderProject();
}
el("undo-edit").onclick = () => restoreHistory(undoStack, redoStack);
el("redo-edit").onclick = () => restoreHistory(redoStack, undoStack);

function seek(at) {
  stop();
  time = at;
  resetLightDraft();
  if (time > timelineLength) {
    timelineLength = time;
    renderTracks();
  }
  if (audioDuration()) audio.currentTime = Math.min(time, audioDuration());
  refreshTime();
  updatePanels();
  draw();
}

function stop() {
  playbackRun++;
  playing = false;
  syncingAudio = false;
  if (!audio.paused) audio.pause();
  cancelAnimationFrame(raf);
  updatePlaybackButtons();
  refreshTime();
}

function tick(now) {
  if (!playing) return;
  const duration = audioDuration();
  const end = playbackEnd();
  if (syncingAudio) {
    time = audio.ended ? duration : audio.currentTime;
    syncingAudio = !audio.ended;
  } else if (lastTick !== undefined) {
    time = Math.min(end, time + (now - lastTick) / 1000);
  }
  lastTick = now;
  refreshTime();
  draw();
  if (time >= end) {
    stop();
    updatePanels();
  } else raf = requestAnimationFrame(tick);
}

function audioDuration() {
  return Number.isFinite(audio.duration) ? audio.duration : 0;
}

function worldAt(x, y, c) {
  const stage = project.stage;
  const {depth} = stage;
  const across = (x - c.cx) / c.scale;
  const screenY = (y - c.cy) / c.scale;
  function atHeight(height) {
    const forward = (screenY + height * c.tilt) / Math.max(.15, c.up);
    return {x: across * c.cos + forward * c.sin + c.focusX, z: -across * c.sin + forward * c.cos + c.focusZ, forward};
  }
  const ground = atHeight(0);
  const hits = [];
  for (const lane of stageLanes(stage)) {
    const [steps, rise] = laneLevels(lane);
    for (let tier = steps; tier >= 0; tier--) {
      const height = tierHeight(tier, lane, rise);
      const point = atHeight(height);
      if (point.x >= lane.left && point.x <= lane.right && Math.abs(point.z) <= depth / 2 &&
          Math.abs(heightAt(point.z, point.x) - height) < .001) {
        hits.push({...point, near: point.forward * c.tilt + height * c.up});
      }
    }
  }
  return hits.sort((a, b) => b.near - a.near)[0] ?? ground;
}

function dragPoint(x, y, c, origin) {
  if (c.up >= .15) {
    const from = worldAt(origin.screenX, origin.screenY, c);
    const to = worldAt(x, y, c);
    return {x: origin.pose.x + to.x - from.x, z: origin.pose.z + to.z - from.z};
  }
  const across = (x - origin.screenX) / c.scale;
  const forward = (y - origin.screenY) / (c.scale * .15);
  return {
    x: origin.pose.x + across * c.cos + forward * c.sin,
    z: origin.pose.z - across * c.sin + forward * c.cos
  };
}

function snapPose(point, id, c, bypass = false) {
  alignment = [];
  gridSnap = undefined;
  if (bypass) return point;
  const aligned = {...point};
  const references = [{x: 0, z: 0}, ...Object.entries(posesAt(time))
    .filter(([other]) => other !== id).map(([, pose]) => pose)];
  const threshold = clamp(6 / c.scale, .06, .22);
  const grid = {x: Math.round(point.x), z: Math.round(point.z)};
  const {width, depth} = project.stage;
  if (Math.abs(grid.x) <= width / 2 && Math.abs(grid.z) <= depth / 2 &&
      Math.hypot(grid.x - point.x, grid.z - point.z) <= threshold) {
    gridSnap = grid;
    return {...point, ...grid};
  }
  for (const axis of ["x", "z"]) {
    let closest = threshold;
    for (const reference of references) {
      const gap = Math.abs(reference[axis] - point[axis]);
      if (gap >= closest) continue;
      closest = gap;
      aligned[axis] = reference[axis];
    }
    if (closest < threshold) alignment.push({axis, value: aligned[axis]});
  }
  return aligned;
}

function saveDrawnPath(dancer, [start, end], stroke) {
  if (stroke.length < 2) return false;
  const a = start.poses[dancer.id], b = end.poses[dancer.id];
  const width = end.time - start.time;
  const points = [a, ...stroke, b];
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1], next = points[i];
    distances.push(distances[i - 1] + Math.hypot(next.x - prev.x, next.z - prev.z));
  }
  const length = distances.at(-1);
  if (!length) return false;
  const saved = (dancer.route ?? []).filter(point => point.time <= start.time || point.time >= end.time);
  for (let i = 1; i < points.length - 1; i++) {
    const ratio = distances[i] / length;
    const at = start.time + width * ratio;
    if (at <= start.time || at >= end.time || at === saved.at(-1)?.time) continue;
    const turn = (b.angle - a.angle + 540) % 360 - 180;
    saved.push({...bounded({...points[i], angle: a.angle + turn * ratio}), time: at});
  }
  dancer.route = saved.sort((left, right) => left.time - right.time);
  return true;
}

canvas.onpointerdown = event => {
  if (presenting || drag || event.button > 2) return;
  if (event.button === 1 || event.button === 2) {
    drag = {pointer: event.pointerId, x: event.clientX, y: event.clientY, pan: {...viewPan}};
    canvas.setPointerCapture(event.pointerId);
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left, y = event.clientY - rect.top;
  if (bendMode && selected && topView) {
    const segment = activeSegment();
    if (!segment.length) return;
    stop();
    drag = {pointer: event.pointerId, bend: true, segment, dancer: selected};
    setBend(project.dancers.find(item => item.id === selected), segment,
      bounded({...worldAt(x, y, camera()), angle: 0}));
    canvas.setPointerCapture(event.pointerId);
    draw();
    return;
  }
  if (freehand && selected) {
    const segment = activeSegment();
    if (!segment.length) return;
    stop();
    drag = {pointer: event.pointerId, segment, dancer: selected,
      stroke: [bounded({...worldAt(x, y, camera()), angle: 0})]};
    canvas.setPointerCapture(event.pointerId);
    draw();
    return;
  }
  const marker = routeMode && routeHits.findLast(point => Math.hypot(point.x - x, point.y - y) < 9);
  if (marker && marker.time !== round(time)) {
    seek(marker.time);
    return;
  }
  const hit = hits.findLast(item => Math.abs(item.x - x) <= item.radius &&
    y >= Math.min(item.headY, item.y) - item.radius &&
    y <= Math.max(item.headY, item.y) + item.radius);
  if (hit) {
    stop();
    select(hit.id);
    const pose = posesAt(time)[selected];
    drag = {pointer: event.pointerId, id: hit.id, dx: x - hit.x, dy: y - hit.y,
      screenX: hit.x, screenY: hit.y, pose};
  } else {
    if (routeMode && selected && !event.altKey && canPlaceRoute(round(time))) {
      stop();
      const c = camera();
      const pose = posesAt(time)[selected];
      editPose(selected, snapPose({...pose, ...worldAt(x, y, c)}, selected, c, event.shiftKey));
      alignment = [];
      gridSnap = undefined;
      commit();
      return;
    }
    drag = {pointer: event.pointerId, x: event.clientX, y: event.clientY, angle, elevation,
      pan: audienceView || topView || event.shiftKey ? {...viewPan} : undefined};
  }
  canvas.setPointerCapture(event.pointerId);
};
canvas.onpointermove = event => {
  if (drag?.pointer !== event.pointerId) return;
  if (drag.bend) {
    const rect = canvas.getBoundingClientRect();
    const control = bounded({...worldAt(event.clientX - rect.left, event.clientY - rect.top, camera()), angle: 0});
    setBend(project.dancers.find(item => item.id === drag.dancer), drag.segment, control);
  } else if (drag.stroke) {
    const rect = canvas.getBoundingClientRect();
    const point = bounded({...worldAt(event.clientX - rect.left, event.clientY - rect.top, camera()), angle: 0});
    const prev = drag.stroke.at(-1);
    if (Math.hypot(point.x - prev.x, point.z - prev.z) >= .22 && drag.stroke.length < 200) drag.stroke.push(point);
  } else if (drag.id) {
    const rect = canvas.getBoundingClientRect();
    const c = camera();
    const point = dragPoint(event.clientX - rect.left - drag.dx,
      event.clientY - rect.top - drag.dy, c, drag);
    drag.changed = editPose(drag.id, snapPose({...drag.pose, ...point}, drag.id, c, event.shiftKey)) || drag.changed;
  } else if (drag.pan) {
    viewPan = {
      x: clamp(drag.pan.x + event.clientX - drag.x, -viewWidth * zoom, viewWidth * zoom),
      y: clamp(drag.pan.y + event.clientY - drag.y, -viewHeight * zoom, viewHeight * zoom)
    };
  } else if (!topView) {
    const yaw = drag.angle + (event.clientX - drag.x) * .008;
    angle = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    elevation = clamp(drag.elevation - (event.clientY - drag.y) * .008, minElevation, maxElevation);
  }
  draw();
};
canvas.oncontextmenu = event => event.preventDefault();
canvas.onlostpointercapture = () => {
  const finished = drag;
  drag = undefined;
  alignment = [];
  gridSnap = undefined;
  if (finished?.bend) {
    commit();
    return;
  }
  if (finished?.stroke && !finished.cancelled) {
    const dancer = project.dancers.find(item => item.id === finished.dancer);
    if (dancer && saveDrawnPath(dancer, finished.segment, finished.stroke)) {
      commit();
      el("status").textContent = "已儲存手繪路徑，按播放預覽。";
      return;
    }
  }
  if (finished?.changed) commit();
  else draw();
};
canvas.onpointercancel = () => {
  if (drag) drag.cancelled = true;
};
canvas.addEventListener("wheel", event => {
  event.preventDefault();
  if (presenting) return;
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewHeight : 1);
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left, y = event.clientY - rect.top;
  const previous = camera();
  const ratioBefore = zoom;
  zoom = clamp(zoom * Math.exp(-delta * (topView ? .006 : .004)), .4, topView ? 5 : 3);
  const ratio = zoom / ratioBefore;
  const next = camera();
  viewPan.x += x - next.cx - (x - previous.cx) * ratio;
  viewPan.y += y - next.cy - (y - previous.cy) * ratio;
  if (drag?.pan) {
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.pan = {...viewPan};
  } else if (drag?.id) {
    const pose = posesAt(time)[drag.id];
    const [screenX, screenY] = projectPoint(pose.x, heightAt(pose.z, pose.x), pose.z, camera());
    Object.assign(drag, {pose, screenX, screenY, dx: x - screenX, dy: y - screenY});
  }
  draw();
}, {passive: false});

for (const name of Object.keys(limits)) {
  const field = el(name);
  field.onchange = () => {
    if (project.stage.preset === "ntu") return;
    const [min, max] = limits[name];
    const entered = field.valueAsNumber;
    if (Number.isFinite(entered)) {
      project.stage[name] = clamp(name === "steps" ? Math.round(entered) : entered, min, max);
      for (const frame of project.frames) {
        for (const dancer of project.dancers) frame.poses[dancer.id] = bounded(frame.poses[dancer.id]);
      }
      for (const dancer of project.dancers) {
        dancer.route = (dancer.route ?? []).map(point => ({...point, ...bounded(point),
          control: point.control && bounded(point.control)}));
      }
      project.truss.z = trussPosition(project.stage, project.truss.z);
    }
    field.value = project.stage[name];
    commit();
  };
}

function usePreset(preset, resetStage = false) {
  stop();
  const oldStage = project.stage;
  const stage = {preset, ...presets[preset]};
  const xScale = resetStage ? 1 : stage.width / oldStage.width;
  const zScale = resetStage ? 1 : stage.depth / oldStage.depth;
  const remap = pose => bounded({
    ...pose, x: pose.x * xScale, z: pose.z * zScale
  }, stage);
  for (const frame of project.frames) {
    for (const {id} of project.dancers) {
      frame.poses[id] = remap(frame.poses[id]);
    }
  }
  for (const dancer of project.dancers) {
    dancer.route = (dancer.route ?? []).map(point => ({...point, ...remap(point),
      control: point.control && remap(point.control)}));
  }
  project.stage = stage;
  project.truss.z = trussPosition(stage, !resetStage && stage.preset === oldStage.preset ? project.truss.z : defaultTrussZ(stage));
  project.truss.rearLayout = trussLayoutVersion;
  zoom = 1;
  if (resetStage) viewPan = {x: 0, y: 0};
  commit();
}

el("preset").onchange = event => usePreset(event.target.value);
el("reset-stage").onclick = () => {
  usePreset(project.stage.preset, true);
  el("status").textContent = "舞台已回到預設尺寸與桁架位置。";
};
el("route-mode").onclick = () => {
  if (playing) seek(round(time));
  routeMode = !routeMode;
  freehand = false;
  bendMode = false;
  el("bend-path").setAttribute("aria-pressed", false);
  el("draw-path").setAttribute("aria-pressed", false);
  el("route-mode").setAttribute("aria-pressed", routeMode);
  if (routeMode) el("top").onclick();
  el("status").textContent = routeMode ? "移到兩個隊形之間，點舞台設定路徑點。按住 Shift 可暫停吸附。" : "";
  draw();
};
el("draw-path").onclick = () => {
  if (!selected || !activeSegment().length) return;
  freehand = !freehand;
  bendMode = false;
  el("bend-path").setAttribute("aria-pressed", false);
  routeMode = freehand;
  el("draw-path").setAttribute("aria-pressed", freehand);
  el("route-mode").setAttribute("aria-pressed", routeMode);
  if (freehand) {
    el("top").onclick();
    el("status").textContent = "拖曳畫出這段路線，放開後會取代這位舞者在本段的路徑。";
  }
  draw();
};
el("bend-path").onclick = () => {
  if (!selected || !activeSegment().length) return;
  bendMode = !bendMode;
  routeMode = bendMode;
  freehand = false;
  el("draw-path").setAttribute("aria-pressed", false);
  el("bend-path").setAttribute("aria-pressed", bendMode);
  el("route-mode").setAttribute("aria-pressed", routeMode);
  if (bendMode) {
    el("top").onclick();
    el("status").textContent = "在舞台按下並拖曳控制點。這會用曲線取代這位舞者目前這段路線。";
  }
  draw();
};
function setDancerTiming(arrive) {
  const at = round(time);
  const dancer = project.dancers.find(item => item.id === selected);
  const [start, end] = activeSegment();
  if (!dancer || !start || !canPlaceRoute(at)) return;
  const routeAt = waypointTime(at);
  const points = segmentPoints(dancer, start, end);
  const pose = arrive ? points.find(point => point.time > routeAt) : points.findLast(point => point.time < routeAt);
  setRoute(dancer, routeAt, pose);
  commit();
  el("status").textContent = arrive
    ? dancer.name + "於 " + at + " 秒抵達下一點，並停留到原定時間。"
    : dancer.name + "停留在上一點，直到 " + at + " 秒。";
}
el("hold-dancer").onclick = () => setDancerTiming(false);
el("arrive-dancer").onclick = () => setDancerTiming(true);
el("route-shape").onchange = event => {
  const dancer = project.dancers.find(item => item.id === selected);
  if (!dancer) return;
  dancer.routeShape = event.target.value;
  commit();
};
el("remove-route").onclick = () => {
  const dancer = project.dancers.find(item => item.id === selected);
  if (!dancer || playing) return;
  dancer.route = (dancer.route ?? []).filter(point => Math.abs(waypointTime(point.time, true) - time) >= .005);
  commit();
};
el("zones").onchange = event => {
  project.stage.zones = event.target.checked;
  commit();
};

for (const id of ["perspective", "top", "audience"]) {
  el(id).onclick = () => {
    if (id === "audience" || (id === "perspective" && audienceView)) {
      angle = defaultAngle;
      elevation = defaultElevation;
      zoom = 1;
      viewPan = {x: 0, y: 0};
    }
    topView = id === "top";
    audienceView = id === "audience";
    updateViewHint();
    for (const mode of ["perspective", "top", "audience"]) el(mode).setAttribute("aria-pressed", mode === id);
    draw();
  };
}

function updateViewHint() {
  el("view-hint").textContent = topView || audienceView
    ? "拖曳舞者移動 · 拖曳空白處平移 · 滾輪縮放"
    : "左鍵拖空白旋轉 · 右鍵拖曳平移 · 滾輪縮放";
}

el("reset-camera").onclick = () => {
  angle = defaultAngle;
  elevation = defaultElevation;
  zoom = 1;
  viewPan = {x: 0, y: 0};
  updateViewHint();
  resize();
};

el("toggle-names").onclick = () => {
  project.showNames = !project.showNames;
  commit();
};
el("toggle-prop-bounds").onclick = () => {
  project.showPropBounds = !project.showPropBounds;
  commit();
};

el("add").onclick = () => {
  stop();
  const id = "d-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  const count = project.dancers.length;
  project.dancers.push({id, name: "舞者 " + (count + 1), color: palette[count % palette.length], route: []});
  for (const frame of project.frames) frame.poses[id] = bounded({x: 0, z: project.stage.depth * .38, angle: 0});
  selected = id;
  commit();
};
function updatePlaybackButtons() {
  const caption = playing ? "❚❚ 暫停" : "▶ 播放";
  el("play").textContent = caption;
  el("fullscreen-play").textContent = caption;
}

async function togglePlayback() {
  if (playing) {
    stop();
    updatePanels();
    return;
  }
  const duration = audioDuration();
  const end = playbackEnd();
  if (time >= end) time = 0;
  resetLightDraft();
  playing = true;
  const run = ++playbackRun;
  lastTick = undefined;
  updatePlaybackButtons();
  el("status").textContent = "";
  refreshTime();
  raf = requestAnimationFrame(tick);
  if (audioUrl && (!duration || time < duration)) {
    try {
      if (duration) audio.currentTime = time;
      await audio.play();
      if (playbackRun !== run || !audioUrl) return;
      const loadedDuration = audioDuration();
      if (loadedDuration && time < loadedDuration) {
        audio.currentTime = time;
        syncingAudio = true;
      } else {
        audio.pause();
      }
    } catch {
      if (playbackRun !== run) return;
      syncingAudio = false;
      el("status").textContent = "這個音檔目前無法播放，舞台會繼續無聲預覽。";
    }
  }
}

el("play").onclick = togglePlayback;
el("fullscreen-play").onclick = togglePlayback;

function setPresentation(active) {
  presenting = active;
  stageView.classList.toggle("presenting", active);
  el("fullscreen-controls").hidden = !active;
  for (const panel of document.querySelectorAll("header, main > aside, footer")) panel.inert = active;
  if (!active && playing) {
    stop();
    updatePanels();
  } else {
    refreshTime();
  }
  resize();
  el(active ? "fullscreen-play" : "fullscreen-start").focus({preventScroll: true});
}

el("fullscreen-start").onclick = () => {
  setPresentation(true);
  if (!playing) togglePlayback();
  stageView.requestFullscreen?.().catch(() => {});
};

el("fullscreen-exit").onclick = () => {
  if (document.fullscreenElement === stageView) document.exitFullscreen();
  else setPresentation(false);
};

document.addEventListener("fullscreenchange", () => {
  if (presenting && document.fullscreenElement !== stageView) setPresentation(false);
});
el("key").onclick = () => { currentFrame(); commit(); };
el("copy-frame").onclick = () => {
  copiedFormation = structuredClone(posesAt(time));
  refreshTime();
  el("status").textContent = "已複製 " + round(time) + " 秒的隊形。跳到目標秒數後按貼上。";
};
el("paste-frame").onclick = () => {
  if (!copiedFormation) return;
  const frame = currentFrame();
  for (const {id} of project.dancers) {
    if (Object.hasOwn(copiedFormation, id)) frame.poses[id] = bounded(copiedFormation[id]);
  }
  commit();
  el("status").textContent = "已貼上隊形到 " + time + " 秒。";
};
el("jump-time").onchange = event => {
  const at = event.target.valueAsNumber;
  if (Number.isFinite(at)) seek(round(clamp(at, 0, maxTime)));
};
el("removeKey").onclick = () => {
  removeFormation(project.frames.find(frame => frame.time === round(time)));
};

el("clear-show-edits").onclick = () => {
  stop();
  project.frames = [project.frames[0]];
  delete project.frames[0].clip;
  for (const dancer of project.dancers) {
    dancer.route = [];
    dancer.actions = [];
    dancer.boundsCues = [];
  }
  project.light.on = false;
  project.lighting = readLighting({bpm: project.lighting.bpm, firstBeat: project.lighting.firstBeat});
  selectedTrack = undefined;
  selectedClip = undefined;
  trackClipboard = undefined;
  copiedFormation = undefined;
  seek(0);
  commit();
  el("status").textContent = "已清空燈光與後續隊形，保留起始站位。可按復原。";
};

function removeFormation(frame) {
  if (!frame || frame.time === 0) return false;
  project.frames = project.frames.filter(item => item !== frame);
  for (const dancer of project.dancers) {
    dancer.route = (dancer.route ?? []).filter(point => point.time < project.frames.at(-1).time);
  }
  selectedTrack = undefined;
  commit();
  return true;
}

function trackSelection() {
  if (!selectedTrack) return undefined;
  const {cue, track} = selectedTrack;
  const items = track === "formation" ? project.frames : project.lighting[track];
  return items.includes(cue) ? selectedTrack : undefined;
}

function copyTrackItem(item) {
  const {cue, track} = item;
  trackClipboard = {track, cue: structuredClone(cue)};
  el("status").textContent = "已複製" + (track === "formation" ? "隊形" : "燈光") + "，移到目標時間後按 Ctrl+V。";
}

function pasteTrackItem() {
  const {track, cue} = trackClipboard;
  const at = round(time);
  if (track === "formation") {
    copiedFormation = structuredClone(cue.poses);
    el("paste-frame").onclick();
    selectedTrack = {track, cue: project.frames.find(frame => frame.time === at)};
    updateTrackHeads();
    return;
  }
  const items = project.lighting[track];
  if (items.some(item => sameCueSlot(track, cue, item, at))) {
    el("status").textContent = "目前時間已有同類燈光，請選別的秒數貼上。";
    return;
  }
  const copy = {...structuredClone(cue), time: at};
  if (cue.end !== undefined) {
    copy.end = at + cue.end - cue.time;
    if (copy.end > maxTime) {
      el("status").textContent = "貼上後會超過時間軸上限。";
      return;
    }
  }
  items.push(copy);
  items.sort((a, b) => a.time - b.time);
  selectedTrack = {track, cue: copy};
  resetLightDraft();
  commit();
  el("status").textContent = "已貼上燈光到 " + at + " 秒。";
}

document.addEventListener("keydown", event => {
  if (presenting) {
    if (event.key === "Escape" && !document.fullscreenElement) setPresentation(false);
    return;
  }
  if (event.target.closest?.("input, textarea, select, [contenteditable]") || el("dancer-editor").open) return;
  const key = event.key.toLowerCase();
  const command = event.ctrlKey || event.metaKey;
  if (command && !event.altKey && (key === "z" || key === "y")) {
    event.preventDefault();
    if (key === "y" || event.shiftKey) el("redo-edit").onclick();
    else el("undo-edit").onclick();
    return;
  }
  if (playing) return;
  const item = trackSelection();
  if (command && key === "c" && item) {
    event.preventDefault();
    copyTrackItem(item);
  } else if (command && key === "v" && trackClipboard) {
    event.preventDefault();
    pasteTrackItem();
  } else if (!command && key === "delete" && item) {
    event.preventDefault();
    if (item.track === "formation") {
      if (!removeFormation(item.cue)) el("status").textContent = "0 秒的起始隊形需保留。";
    } else {
      project.lighting[item.track] = project.lighting[item.track].filter(cue => cue !== item.cue);
      selectedTrack = undefined;
      resetLightDraft();
      commit();
      el("status").textContent = "已刪除燈光。";
    }
  }
});
el("load-audio").onclick = () => el("audio-file").click();
el("audio-file").onchange = event => {
  const file = event.target.files[0];
  if (!file) return;
  clearAudio();
  audioUrl = URL.createObjectURL(file);
  el("audio-label").textContent = file.name;
  el("clear-audio").hidden = false;
  audio.src = audioUrl;
  event.target.value = "";
};

function clearAudio(keepPreview = false) {
  if (!audioUrl) return;
  if (keepPreview !== true) stop();
  else {
    syncingAudio = false;
    playbackRun++;
  }
  const removedUrl = audioUrl;
  audioUrl = undefined;
  audio.removeAttribute("src");
  audio.load();
  URL.revokeObjectURL(removedUrl);
  el("audio-label").textContent = "";
  el("clear-audio").hidden = true;
  refreshFrames();
}

el("clear-audio").onclick = clearAudio;
audio.onloadedmetadata = () => {
  if (!audioDuration() || audioDuration() > maxTime) {
    clearAudio(playing);
    el("status").textContent = "請選擇長度不超過 24 小時的音訊。";
    return;
  }
  audio.currentTime = Math.min(time, audioDuration());
  refreshFrames();
  el("status").textContent = "音樂已載入。播放時，隊形會跟著音訊時間移動。";
};
audio.onerror = () => {
  if (!audioUrl) return;
  clearAudio(playing);
  el("status").textContent = "無法讀取這個音檔，仍可播放無聲的舞台預覽。";
};

const lightFields = [
  ["x", -20, 20], ["z", -20, 20], ["radius", .1, 20], ["intensity", 0, 100]
];
for (const [name, min, max] of lightFields) {
  const input = el("light-" + name);
  input.min = min;
  input.max = max;
  input.oninput = () => {
    if (!Number.isFinite(input.valueAsNumber)) return;
    project.light[name] = clamp(input.valueAsNumber, min, max);
    save();
    draw();
  };
  input.onchange = showDimensions;
}
el("light-on").onchange = event => {
  project.light.on = event.target.checked;
  commit();
};
el("light-color").oninput = event => {
  project.light.color = event.target.value;
  save();
  draw();
};
el("truss-on").onchange = event => {
  project.truss.on = event.target.checked;
  commit();
};
el("truss-z").onchange = event => {
  const value = event.target.valueAsNumber;
  if (Number.isFinite(value)) {
    project.truss.z = trussPosition(project.stage, value);
    project.truss.rearLayout = trussLayoutVersion;
  }
  commit();
};

function resetLightDraft() {
  lightOverride = false;
  frontOverride = false;
  lightPreviewRunning = false;
  cancelAnimationFrame(lightPreviewFrame);
  lightDraft = readLightScene(activeLightScene(time));
  frontDraft = [...(activeFaceScene(time)?.front ?? lightDraft.front)];
  showLightConsole();
}

function previewLights() {
  cancelAnimationFrame(lightPreviewFrame);
  lightOverride = true;
  lightPreviewStarted = performance.now();
  lightPreviewTime = time;
  draw();
  if (lightPreviewRunning && !playing) {
    lightPreviewFrame = requestAnimationFrame(tickLightPreview);
  }
}

function tickLightPreview() {
  if (!lightOverride || playing || !lightPreviewRunning) return;
  if ((performance.now() - lightPreviewStarted) / 1000 >= lightPreviewDuration) {
    stopLightCombo();
    return;
  }
  draw();
  lightPreviewFrame = requestAnimationFrame(tickLightPreview);
}

function currentLightPattern(scene) {
  if (scene.effects.includes("fast") || scene.effects.includes("slow")) return "custom";
  return Object.keys(lightPatterns).find(key => {
    const [cycle, flash, flow] = lightPatterns[key];
    return scene.cycle === cycle && scene.flash === flash && scene.effects.includes("flow") === flow;
  }) ?? "custom";
}

function lightSceneName(cue) {
  if (cue.blackout) return "全暗";
  if (cue.effects.includes("fast")) return "爆閃";
  if (cue.effects.includes("flow")) return cue.flash ? "流動閃爍" : "流動";
  if (cue.cycle) return cue.flash ? "雙色交替閃" : "雙色交替";
  return cue.flash ? "閃爍" : "常亮";
}

const washInputs = Array.from({length: 6}, (_, index) => {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "color";
  input.oninput = () => {
    lightDraft.blackout = false;
    lightDraft[lightDraft.bank][index] = input.value;
    previewLights();
  };
  label.append("染色燈 " + (index + 1), input);
  el("wash-bank").append(label);
  return input;
});
const frontButtons = frontChannels.map((name, index) => {
  const node = button(name, () => {
    frontDraft[index] = !frontDraft[index];
    frontOverride = true;
    showLightConsole();
    draw();
  }, false);
  el("front-bank").append(node);
  return node;
});

el("front-all-off").onclick = () => {
  frontDraft = frontChannels.map(() => false);
  frontOverride = true;
  showLightConsole();
  draw();
};
el("save-face-scene").onclick = () => {
  const at = round(time);
  const end = Math.min(maxTime, at + beatSeconds() * basicLightBeats);
  if (end <= at) return;
  const cue = {time: at, end, front: [...frontDraft]};
  project.lighting.faceScenes = [...project.lighting.faceScenes.filter(item => !sameCueSlot("faceScenes", cue, item, at)), cue]
    .sort((a, b) => a.time - b.time);
  selectedTrack = {track: "faceScenes", cue};
  frontOverride = false;
  commit();
  el("status").textContent = "已加入面光軌。";
};

function showLightConsole() {
  const basicPattern = el("simple-light-pattern").value;
  el("simple-light-color-row").hidden = basicPattern === "blackout";
  el("simple-second-color-row").hidden = basicPattern !== "alternatePulse";
  el("simple-burst-seconds-row").hidden = basicPattern !== "burst";
  el("simple-light-bpm").hidden = ["burst", "steady", "blackout"].includes(basicPattern);
  el("simple-light-bpm").textContent = (project.lighting.bpm ?? 120) + " BPM";
  el("effect-only").checked = lightDraft.effectOnly;
  el("bank-selector").hidden = lightDraft.effectOnly || !lightDraft.cycle;
  el("wash-bank").hidden = lightDraft.effectOnly;
  for (const bank of ["a", "b"]) el("bank-" + bank).setAttribute("aria-pressed", lightDraft.bank === bank);
  el("bank-cycle").checked = lightDraft.cycle;
  el("bank-flash").checked = lightDraft.flash;
  el("light-pattern").value = currentLightPattern(lightDraft);
  el("preview-light-combo").textContent = lightPreviewRunning ? "停止試播" : "試播燈光";
  el("preview-light-combo").setAttribute("aria-pressed", lightPreviewRunning);
  el("song-bpm").value = project.lighting.bpm ?? 120;
  el("first-beat-time").textContent = round(project.lighting.firstBeat) + " 秒";
  el("bank-clock").value = lightDraft.clock;
  el("bank-beats").value = lightDraft.beats;
  el("bank-beats-row").hidden = lightDraft.clock !== "beat";
  el("bank-interval-row").hidden = lightDraft.clock !== "seconds";
  for (const effect of ["fast", "slow", "flow"]) el("stack-" + effect).checked = lightDraft.effects.includes(effect);
  el("bank-interval").value = lightDraft.interval;
  washInputs.forEach((input, index) => {
    input.value = lightDraft[lightDraft.bank][index];
    input.disabled = index >= project.light.count;
  });
  frontButtons.forEach((node, index) => node.setAttribute("aria-pressed", frontDraft[index]));
  el("lighting-list").replaceChildren(...project.lighting.scenes.map(cue => {
    const row = document.createElement("div");
    const label = lightSceneName(cue);
    const title = round(cue.time) + (cue.end === undefined ? "" : "–" + round(cue.end)) +
      " 秒 · " + (cue.effectOnly ? "效果 · " : "") + label;
    row.append(button(title, () => {
      seek(cue.time);
      lightDraft = readLightScene(cue);
      showLightConsole();
      el("light-range-start").value = round(cue.time);
      el("light-range-end").value = cue.end === undefined ? "" : round(cue.end);
    }),
      button("移除", () => {
        project.lighting.scenes = project.lighting.scenes.filter(item => item !== cue);
        resetLightDraft();
        commit();
      }));
    return row;
  }));
}

function applyBasicLighting() {
  const pattern = el("simple-light-pattern").value;
  const blackout = pattern === "blackout";
  const [cycle, flash, flow] = lightPatterns[pattern] ?? lightPatterns.steady;
  const firstColor = blackout ? "#000000" : basicLightColors[el("simple-light-color").value];
  const secondColor = blackout ? "#000000" : basicLightColors[el("simple-second-color").value];
  lightDraft = {...lightDraft, a: Array(6).fill(firstColor), b: Array(6).fill(secondColor),
    bank: "a", blackout, effectOnly: false, cycle, flash, effects: pattern === "burst" ? ["fast"] : flow ? ["flow"] : [],
    clock: "beat", beats: 1};
  if (blackout) lightDraft.front = frontChannels.map(() => false);
}

function basicLightingDuration() {
  if (el("simple-light-pattern").value === "burst") {
    return clamp(finiteOr(el("simple-burst-seconds").valueAsNumber, 2), .5, 600);
  }
  return beatSeconds() * basicLightBeats;
}

el("simple-light-pattern").onchange = showLightConsole;
el("toggle-advanced-light").onclick = () => {
  const panel = el("advanced-lighting");
  panel.hidden = !panel.hidden;
  el("toggle-advanced-light").setAttribute("aria-expanded", !panel.hidden);
  el("toggle-advanced-light").textContent = panel.hidden ? "進階設定" : "收起進階設定";
};
el("add-simple-light").onclick = () => {
  const at = round(time);
  const end = Math.min(maxTime, at + basicLightingDuration());
  if (end <= at) {
    el("status").textContent = "時間軸已到上限。";
    return;
  }
  applyBasicLighting();
  saveLightScene(at, end);
};

el("effect-only").onchange = event => {
  lightDraft.effectOnly = event.target.checked;
  showLightConsole();
  previewLights();
};

for (const bank of ["a", "b"]) {
  el("bank-" + bank).onclick = () => {
    lightDraft.bank = bank;
    showLightConsole();
    previewLights();
  };
}
el("light-pattern").onchange = event => {
  const values = lightPatterns[event.target.value];
  if (values) {
    const [cycle, flash, flow] = values;
    Object.assign(lightDraft, {cycle, flash, effects: flow ? ["flow"] : []});
  } else {
    el("advanced-light-effects").open = true;
  }
  showLightConsole();
  previewLights();
};
function startLightPreview(duration) {
  lightPreviewDuration = duration;
  lightPreviewRunning = true;
  showLightConsole();
  previewLights();
}
el("preview-light-combo").onclick = () => {
  if (lightPreviewRunning) {
    stopLightCombo();
    return;
  }
  applyBasicLighting();
  startLightPreview(basicLightingDuration());
};
el("preview-advanced-light").onclick = () => {
  const start = parseLightTime(el("light-range-start").value);
  const end = parseLightTime(el("light-range-end").value);
  startLightPreview(end > start ? end - start : Infinity);
};
function stopLightCombo() {
  lightPreviewRunning = false;
  lightOverride = false;
  cancelAnimationFrame(lightPreviewFrame);
  showLightConsole();
  draw();
}
el("bank-cycle").onchange = event => {
  lightDraft.cycle = event.target.checked;
  showLightConsole();
  previewLights();
};
el("bank-flash").onchange = event => {
  lightDraft.flash = event.target.checked;
  showLightConsole();
  previewLights();
};
el("bank-clock").onchange = event => {
  lightDraft.clock = event.target.value;
  showLightConsole();
  previewLights();
};
el("bank-beats").onchange = event => {
  lightDraft.beats = Number(event.target.value);
  showLightConsole();
  previewLights();
};
el("song-bpm").onchange = event => {
  const value = event.target.valueAsNumber;
  if (Number.isFinite(value)) project.lighting.bpm = Math.round(clamp(value, 1, 400));
  commit();
};
el("set-first-beat").onclick = () => {
  project.lighting.firstBeat = round(time);
  commit();
  el("status").textContent = "已將 " + project.lighting.firstBeat + " 秒設為第一拍。";
};
el("bank-interval").onchange = event => {
  lightDraft.interval = clamp(finiteOr(event.target.valueAsNumber, 1), .3, 60);
  showLightConsole();
  previewLights();
};
for (const effect of ["fast", "slow", "flow"]) {
  el("stack-" + effect).onchange = event => {
    lightDraft.effects = lightDraft.effects.filter(item => item !== effect);
    if (event.target.checked) lightDraft.effects.push(effect);
    showLightConsole();
    previewLights();
  };
}
el("light-all-off").onclick = () => {
  lightDraft = readLightScene();
  showLightConsole();
  previewLights();
};

function saveLightScene(at, end) {
  const cue = {time: at, end, ...structuredClone(lightDraft)};
  project.lighting.scenes = [...project.lighting.scenes.filter(item => !sameCueSlot("scenes", cue, item, at)), cue]
    .sort((a, b) => a.time - b.time);
  lightOverride = false;
  lightPreviewRunning = false;
  cancelAnimationFrame(lightPreviewFrame);
  commit();
  el("status").textContent = end === undefined ? "已儲存 " + round(at) + " 秒的燈光。" :
    "已儲存 " + round(at) + " 到 " + round(end) + " 秒的燈光片段。";
}
el("save-light-scene").onclick = () => saveLightScene(round(time));
el("save-light-beat").onclick = () => saveLightScene(nearestBeat(time));

function parseLightTime(value) {
  const text = value.trim();
  const clock = text.match(/^([0-9]+):([0-5][0-9](?:[.][0-9]+)?)$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  return /^[0-9]+(?:[.][0-9]+)?$/.test(text) ? Number(text) : NaN;
}

el("save-light-range").onclick = () => {
  const at = parseLightTime(el("light-range-start").value);
  const end = parseLightTime(el("light-range-end").value);
  if (!(at >= 0 && end > at && end <= maxTime)) {
    el("status").textContent = "請輸入有效的開始與結束時間，例如 1:00 到 1:30。";
    return;
  }
  saveLightScene(at, end);
};
el("wash-count").onchange = event => {
  project.light.count = Number(event.target.value);
  commit();
};

function showDimensions() {
  el("toggle-names").textContent = project.showNames ? "隱藏姓名" : "顯示姓名";
  el("toggle-prop-bounds").setAttribute("aria-pressed", project.showPropBounds);
  el("toggle-prop-bounds").textContent = project.showPropBounds ? "隱藏界線" : "顯示界線";
  const ntu = project.stage.preset === "ntu";
  for (const name of Object.keys(limits)) {
    el(name).value = project.stage[name];
    el(name).readOnly = ntu;
  }
  el("preset").value = project.stage.preset;
  el("venue-options").hidden = !ntu;
  el("venue-note").textContent = ntu ? "固定場地 · 高差 1.80 m · 中央四個踏面（不含平台），第四階至上平台高 0.20 m" : "";
  el("custom-stage-dimensions").hidden = ntu;
  el("zones").checked = Boolean(project.stage.zones);
  for (const [name] of lightFields) el("light-" + name).value = project.light[name];
  el("light-on").checked = project.light.on;
  el("light-color").value = project.light.color;
  el("truss-on").checked = project.truss.on;
  el("truss-z").value = project.truss.z;
  el("wash-count").value = project.light.count;
  showLightConsole();
}
resetLightDraft();
showDimensions();
updatePanels();
refreshFrames();
new ResizeObserver(resize).observe(canvas);
resize();

