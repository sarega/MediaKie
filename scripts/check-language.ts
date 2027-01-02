import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import {
  languages,
  previewLanguage,
  restoreDesktopLanguage,
  saveLanguage,
  translate,
  ui,
  uiDate,
} from '../src/i18n';
import th from '../src/i18n/th.json';
import { cameraCurves, modes, passes } from '../src/models/cameraLab';
import { cameraChannels, moveNames } from '../src/models/cameraMotion';
import {agentGroups,cameraGroups,shortcutTitles,fixedCameraKeys} from '../src/models/workspaceShortcuts';
import {commandNames,workspaceAreas} from '../src/models/agentActions';
import { shortcutGroups } from '../src/models/editorShortcuts';
import { MODEL_REGISTRY } from '../src/models/registry';
import { WORKFLOWS } from '../src/models/workflows';
import { referenceRoles } from '../src/models/shooting';
import { linkRoles, departments, contextKeys } from '../src/models/productionSession';
import { soundModels } from '../src/models/shootingModels';
import { laneNames, presets } from '../src/models/automation';
import { modes as compareModes } from '../src/models/cutReview';
import { ASSET_ROLES } from '../src/models/assets';
import { ALL_CINEMA_PRESETS, CINEMA_BUNDLES } from '../src/models/cinemaPresets';
import { librarySortOptions } from '../src/models/librarySort';

assert.ok(languages.some((l) => l.id === 'th') && languages.some((l) => l.id === 'en'));
const name = 'Save {0} $& <dialog> ช็อตหนึ่ง';
assert.equal(translate('th', 'Saved {0}', name), 'บันทึก ' + name + ' แล้ว');
assert.equal(translate('en', 'Saved {0}', name), 'Saved ' + name);
assert.equal(translate('th', 'unknown {0}', name), 'unknown ' + name);
assert.equal(translate('th', '__proto__'), '__proto__');
previewLanguage('th');
assert.equal(ui('Shot name'), 'ชื่อช็อต');
assert.equal(uiDate('not a time'), 'ไม่พบวันที่');
assert.equal(uiDate(1000000000), new Date(1000000000).toLocaleString('th-TH'));
previewLanguage('en');
assert.equal(ui('Shot name'), 'Shot name');

// The web view and the host can have different values after a short session.
// Only the host's acknowledged save should change the language on relaunch.
{
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let stored = 'en';
  let device = 'th';
  let writable = false;
  const shell = {
    __MEDIAKIE_DESKTOP__: true,
    __TAURI_INTERNALS__: {
      invoke: async (command: string, args?: { language: string }) => {
        if (command === 'get_interface_language') return device;
        assert.equal(command, 'save_interface_language');
        if (!writable) throw Error('Unavailable');
        device = args!.language;
      },
    },
  };
  const storage = {
    getItem: () => stored,
    setItem: (_key: string, value: string) => {
      stored = value;
    },
  };
  try {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: shell });
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
    await restoreDesktopLanguage();
    assert.equal(ui('Shot name'), 'ชื่อช็อต');
    assert.equal(stored, 'th');
    await assert.rejects(saveLanguage('en'), /บันทึกการตั้งค่าไม่ได้/);
    assert.equal(stored, 'th');
    assert.equal(device, 'th');
    writable = true;
    await saveLanguage('en');
    assert.equal(device, 'en');
    assert.equal(stored, 'en');
    device = 'unsupported';
    await restoreDesktopLanguage();
    assert.equal(ui('Shot name'), 'Shot name');
    shell.__MEDIAKIE_DESKTOP__ = false;
    await saveLanguage('th');
    assert.equal(stored, 'th');
    assert.equal(device, 'unsupported');
  } finally {
    previewLanguage('en');
    for (const [key, value] of [
      ['window', oldWindow],
      ['localStorage', oldStorage],
    ] as const) {
      if (value) Object.defineProperty(globalThis, key, value);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

const slots = (value: string) => (value.match(/\{\d+\}/g) ?? []).sort();
for (const [key, value] of Object.entries(th)) {
  assert.ok(key.trim() && value.trim(), key);
  assert.deepEqual(slots(value), slots(key), 'Translation placeholders for ' + key);
}
const missing = new Set<string>();
const requireLabel = (label: string) => {
  if (label && !Object.hasOwn(th, label)) missing.add(label);
};
for (const { label } of Object.values(cameraChannels)) requireLabel(label);
for (const { label, shortLabel, subtitle } of ALL_CINEMA_PRESETS) {
  requireLabel(label);
  if (!/^(?:\d+mm|f\/[\d.]+|ECU|CU|MCU|MS|WS|EWS)$/.test(shortLabel)) requireLabel(shortLabel);
  requireLabel(subtitle);
}
for (const { name, tagline } of CINEMA_BUNDLES) {
  requireLabel(name);
  requireLabel(tagline);
}
for (const [, label] of librarySortOptions) requireLabel(label);
for (const item of [cameraCurves, modes, passes, moveNames, laneNames])
  Object.values(item).forEach(requireLabel);
for (const list of [presets, compareModes, referenceRoles, linkRoles, departments, contextKeys, ASSET_ROLES])
  list.forEach(requireLabel);
for (const { label } of Object.values(soundModels)) requireLabel(label);
Object.values(commandNames).forEach(requireLabel);
Object.values(shortcutTitles).forEach(requireLabel);
workspaceAreas.forEach(requireLabel);
for(const [label] of fixedCameraKeys)requireLabel(label);
for (const group of [...shortcutGroups,...cameraGroups,...agentGroups]) {
  requireLabel(group.label);
  for (const [, label] of group.commands) requireLabel(label);
}
for (const w of WORKFLOWS) {
  requireLabel(w.label);
  requireLabel(w.hint);
}
for (const model of MODEL_REGISTRY) {
  requireLabel(model.category);
  requireLabel(model.description);
  requireLabel(model.unavailableReason);
  requireLabel(model.creditEstimator?.label);
  for (const p of model.params ?? []) {
    if (!['HDR', 'MagicPrompt'].includes(p.name)) requireLabel(p.name);
  }
}

// Leave brand names, keyboard legends, units, paths and the GNM attribution as written.
const plain =
  /^(?:[a-zA-Z]|TC|ADJ|HFOV|CAM|ON|A\/B|35mm|AVFoundation|I–O|dBTP|LUFS-I|JSON|st|px|fps\.?|mm|MB|\+?V[12]|T1|[XY] \(%\)|% · [XY]|@Image|@Video|Kie|Kie.ai|Kie · (?:DeepSeek|Gemini Flash)|Higgsfield|GPT-6.3 Astra|DeepSeek|Gemini Flash|\+? ?Finder|Camera Lab|Kai Media Studio(?: v)?|Google GNM Body v4.0 preview .*|MEDIAKIE_CACHE_DIR|data\/(?:archives)?|\.kaiproject.zip|\/Users\/you\/Movies\/Kai Media Studio|http:\/\/127\.0\.0\.1:11434\/v1|&times;)$/i;
const attributes =
  /^(?:aria-label|aria-description|aria-valuetext|placeholder|title|label|alt|data-short|caption|heading|description|ariaLabel|help)$/;
let calls = 0;
for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) =>
  /\.[tj]sx?$/.test(f),
)) {
  const tree = ts.createSourceFile(file, readFileSync('src/' + file, 'utf8'), ts.ScriptTarget.Latest, true);
  function visit(n: ts.Node) {
    const where = () => file + ' line ' + (tree.getLineAndCharacterOfPosition(n.getStart()).line + 1);
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'workspaceDialog') {
      for (const i of [0, 1, 2, 4]) {
        const arg = n.arguments[i];
        if (arg && ts.isStringLiteral(arg)) requireLabel(arg.text);
      }
    }
    if (
      ts.isCallExpression(n) &&
      ts.isIdentifier(n.expression) &&
      n.expression.text === 'ui' &&
      n.arguments[0] &&
      ts.isStringLiteral(n.arguments[0])
    ) {
      const key = n.arguments[0].text;
      requireLabel(key);
      assert.equal(new Set(slots(key)).size, n.arguments.length - 1, where() + ' · ' + key);
      calls++;
    }
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === 'option' && /\bui\(/.test(n.getText())) {
      assert.ok(
        n.openingElement.attributes.properties.some(
          (a) => ts.isJsxAttribute(a) && a.name.getText() === 'value',
        ),
        where() + ' · missing stable option value',
      );
    }
    const text = (
      ts.isJsxText(n)
        ? n.text
        : ts.isJsxAttribute(n) &&
            n.initializer &&
            attributes.test(n.name.getText()) &&
            ts.isStringLiteral(n.initializer)
          ? n.initializer.text
          : ''
    )
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/^[· ]+|[· →]+$/g, '');
    if (/[a-zA-Zก-๙]/.test(text) && !plain.test(text)) missing.add(where() + ' · raw UI text “' + text + '”');
    ts.forEachChild(n, visit);
  }
  visit(tree);
}
// These strings reach ui(error) or ui(job.detail) via the desktop API.
// Scanning only JSX would miss new render errors and progress messages.
for (const file of readdirSync('providers').filter((f) =>
  /^(?:engine-|scene-|bloodshot-|hyperframes-render|motion-sources).*\.ts$/.test(f),
)) {
  const tree = ts.createSourceFile(file, readFileSync('providers/' + file, 'utf8'), ts.ScriptTarget.Latest, true);
  function visit(n: ts.Node) {
    if (ts.isCallExpression(n)) {
      const target = n.expression;
      const name = ts.isIdentifier(target) ? target.text :
        ts.isPropertyAccessExpression(target) && target.name.text === 'progress' ? 'progress' : '';
      const label = n.arguments[0];
      if (['failure', 'progress', 'stop', 'error'].includes(name) && label && ts.isStringLiteral(label))
        requireLabel(label.text);
    }
    ts.forEachChild(n, visit);
  }
  visit(tree);
}
assert.deepEqual([...missing].sort(), []);
console.log(
  'Language checks passed · ' +
    Object.keys(th).length +
    ' translations, ' +
    calls +
    ' UI calls, camera controls, commands, workflows, model fields and option values.',
);
