import * as THREE from 'three';

/**
 * Exact geometric center/intersection target inside the letter V.
 * Camera Scene 4 & Scene 5 lock onto and crash-zoom directly through this coordinate.
 */
export const V_CENTER = { x: 0, y: 0.08, z: 0 };

export const MVR_EXTRUSION_SETTINGS = {
  depth: 0.44,
  bevelEnabled: true,
  bevelThickness: 0.065,
  bevelSize: 0.05,
  bevelOffset: 0,
  bevelSegments: 4,
  curveSegments: 28
};

/**
 * Creates the 2D vector shape for letter M (positioned on the left).
 */
export function createShapeM() {
  const shape = new THREE.Shape();
  shape.moveTo(-2.38, -0.85);
  shape.lineTo(-2.12, -0.85);
  shape.lineTo(-2.12, 0.34);
  shape.lineTo(-1.68, -0.46);
  shape.lineTo(-1.24, 0.34);
  shape.lineTo(-1.24, -0.85);
  shape.lineTo(-0.98, -0.85);
  shape.lineTo(-0.98, 0.85);
  shape.lineTo(-1.28, 0.85);
  shape.lineTo(-1.68, 0.08);
  shape.lineTo(-2.08, 0.85);
  shape.lineTo(-2.38, 0.85);
  shape.closePath();
  return shape;
}

/**
 * Creates the 2D vector shape for letter V (centered cleanly at x = 0).
 */
export function createShapeV() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.17, -0.85);
  shape.lineTo(0.17, -0.85);
  shape.lineTo(0.74, 0.85);
  shape.lineTo(0.45, 0.85);
  shape.lineTo(0.0, -0.4);
  shape.lineTo(-0.45, 0.85);
  shape.lineTo(-0.74, 0.85);
  shape.closePath();
  return shape;
}

/**
 * Creates the 2D vector shape for letter R (positioned on the right).
 */
export function createShapeR() {
  const shape = new THREE.Shape();
  shape.moveTo(0.98, -0.85);
  shape.lineTo(1.26, -0.85);
  shape.lineTo(1.26, -0.1);
  shape.lineTo(1.54, -0.1);
  shape.lineTo(1.96, -0.85);
  shape.lineTo(2.28, -0.85);
  shape.lineTo(1.83, -0.05);
  shape.bezierCurveTo(2.14, 0.04, 2.24, 0.24, 2.24, 0.44);
  shape.bezierCurveTo(2.24, 0.72, 2.0, 0.85, 1.66, 0.85);
  shape.lineTo(0.98, 0.85);
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(1.26, 0.14);
  hole.lineTo(1.26, 0.6);
  hole.lineTo(1.64, 0.6);
  hole.bezierCurveTo(1.86, 0.6, 1.94, 0.51, 1.94, 0.37);
  hole.bezierCurveTo(1.94, 0.23, 1.86, 0.14, 1.64, 0.14);
  hole.closePath();

  shape.holes.push(hole);
  return shape;
}

/**
 * Creates a procedural brushed-silver anisotropy DataTexture (no DOM canvas required, works in Node & Browser).
 */
export function createBrushedMetalTexture(width = 256, height = 256) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    // Deterministic horizontal brushed streaks with subtle fine noise
    const streak = Math.sin(y * 0.73) * 10 + Math.cos(y * 1.91) * 7;
    for (let x = 0; x < width; x += 1) {
      const fine = Math.sin((x * 0.17) + (y * 2.3)) * 5;
      const val = Math.max(185, Math.min(255, Math.round(226 + streak + fine)));
      const idx = (y * width + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = Math.min(255, val + 4);
      data[idx + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(0.35, 0.35);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Creates the metallic silver face material and champagne-gold beveled edge material.
 */
export function createMvrMaterials(brushedTex = null) {
  const silverMaterial = new THREE.MeshStandardMaterial({
    name: 'MVR_Brushed_Silver',
    color: new THREE.Color(0xd9e1ec),
    metalness: 0.92,
    roughness: 0.25,
    bumpMap: brushedTex,
    bumpScale: brushedTex ? 0.006 : 0,
    roughnessMap: brushedTex,
    envMapIntensity: 1.5
  });

  const goldMaterial = new THREE.MeshStandardMaterial({
    name: 'MVR_Champagne_Gold_Edge',
    color: new THREE.Color(0xe6ba5c),
    metalness: 0.94,
    roughness: 0.18,
    emissive: new THREE.Color(0x4a3108),
    emissiveIntensity: 0.22,
    envMapIntensity: 1.65
  });

  return { silverMaterial, goldMaterial };
}

/**
 * Builds the complete beveled 3D MVR logo Group centered around z = 0,
 * with a dedicated V_Center_Target Object3D at V_CENTER.
 */
export function createMvrLogoGroup({ withBrushedTexture = true } = {}) {
  const brushedTex = withBrushedTexture ? createBrushedMetalTexture() : null;
  const { silverMaterial, goldMaterial } = createMvrMaterials(brushedTex);

  const root = new THREE.Group();
  root.name = 'MVR_Logo_Root';

  const zOffset = -(MVR_EXTRUSION_SETTINGS.depth * 0.5);
  const defs = [
    { name: 'Letter_M', shape: createShapeM() },
    { name: 'Letter_V', shape: createShapeV() },
    { name: 'Letter_R', shape: createShapeR() }
  ];

  const geometries = [];
  for (const def of defs) {
    const geo = new THREE.ExtrudeGeometry(def.shape, MVR_EXTRUSION_SETTINGS);
    geo.translate(0, 0, zOffset);
    geo.computeVertexNormals();
    geometries.push(geo);

    const mesh = new THREE.Mesh(geo, [silverMaterial, goldMaterial]);
    mesh.name = def.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  const vTarget = new THREE.Object3D();
  vTarget.name = 'V_Center_Target';
  vTarget.position.set(V_CENTER.x, V_CENTER.y, V_CENTER.z);
  root.add(vTarget);

  return {
    group: root,
    vTarget,
    silverMaterial,
    goldMaterial,
    geometries,
    textures: brushedTex ? [brushedTex] : []
  };
}
