import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const COMPONENTS = 'node_modules/@maplibre/maplibre-react-native/android/src/main/java/org/maplibre/reactnative/components';
const MAP_VIEW = `${COMPONENTS}/mapview/MLRNMapView.kt`;
const POINT_ANNOTATION = `${COMPONENTS}/annotations/pointannotation/MLRNPointAnnotation.kt`;

const replaceOnce = (content, from, to) => {
  if (content.includes(to)) return content;
  if (!content.includes(from)) throw new Error(`[patch-maplibre-gestures] not found: ${from.trim().split('\n')[0]}`);
  return content.replace(from, to);
};

const keepRotatingWhileScaling = (content) =>
  replaceOnce(
    content,
    '        if (rotateEnabled != null && uiSettings.isRotateGesturesEnabled != rotateEnabled) {',
    `        uiSettings.setDisableRotateWhenScaling(false)
        if (rotateEnabled != null && uiSettings.isRotateGesturesEnabled != rotateEnabled) {`,
  );

// The manager of draggable annotations asks the render thread what is under
// the finger on every event of a pan, and the UI thread waits for the answer
// (5 ms each on a Snapdragon 695). Only the pin being placed and a searched
// place need it, so it exists only while there is one. A tap still asks it
// first. Its layer goes on top of the layers there are, so the pin is drawn
// over the posts' pins, as the web's marker is. The manager takes no layer
// to sit above: the plugin reads that id as another manager's and crashes on
// a style layer.
export function makeSymbolManagerLazy(content) {
  const steps = [
    [
      '            createSymbolManager(style)\n',
      `            mapLibreMap.addOnMapClickListener(this)
            mapLibreMap.addOnMapLongClickListener(this)
`,
    ],
    [
      '    fun getSymbolManager(): SymbolManager = symbolManager!!\n',
      `    fun getSymbolManager(): SymbolManager {
        if (symbolManager == null) createSymbolManager(mapLibreMap!!.style!!)
        return symbolManager!!
    }

    fun releaseSymbolManager() {
        val manager = symbolManager ?: return
        if (manager.annotations.size() > 0) return
        manager.onDestroy()
        mapLibreMap?.style?.removeLayer(manager.layerId)
        symbolManager = null
    }
`,
    ],
    [
      '        symbolManager = SymbolManager(this, this.mapLibreMap!!, style)\n',
      `        mapLibreMap!!.removeOnMapClickListener(this)
        mapLibreMap!!.removeOnMapLongClickListener(this)
        symbolManager = SymbolManager(this, this.mapLibreMap!!, style)
`,
    ],
  ];
  return steps.reduce((patched, [from, to]) => replaceOnce(patched, from, to), content);
}

export const releaseAfterDelete = (content) =>
  replaceOnce(
    content,
    '            map.getSymbolManager().delete(mAnnotation)\n',
    `            map.getSymbolManager().delete(mAnnotation)
            map.releaseSymbolManager()
`,
  );

const PATCHES = [
  [MAP_VIEW, (content) => makeSymbolManagerLazy(keepRotatingWhileScaling(content))],
  [POINT_ANNOTATION, releaseAfterDelete],
];

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  for (const [file, patch] of PATCHES) {
    if (!fs.existsSync(file)) {
      console.log(`[patch-maplibre-gestures] ${file} not found (skipped)`);
      continue;
    }
    const content = fs.readFileSync(file, 'utf8');
    const patched = patch(content);
    if (patched !== content) fs.writeFileSync(file, patched, 'utf8');
    console.log(`[patch-maplibre-gestures] ${path.basename(file)} patched`);
  }
}
