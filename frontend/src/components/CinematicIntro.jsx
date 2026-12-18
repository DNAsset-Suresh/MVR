import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  V_CENTER,
  createBrushedMetalTexture,
  createMvrLogoGroup,
  createMvrMaterials
} from '../utils/mvrLogoGeometry';
import './CinematicIntro.css';

const TOTAL_DURATION = 3.5; // seconds across Scenes 1–5
const TIMELINE_DURATION = 4.2; // normalized scene keyframe span
const MODEL_URL = '/models/mvr-logo.glb';

/**
 * Exact 1D cubic-bezier solver (Newton-Raphson + binary fallback)
 * matching CSS cubic-bezier(x1, y1, x2, y2).
 */
function cubicBezier(x1, y1, x2, y2, t) {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped === 0 || clamped === 1) return clamped;

  const evalBez = (u, p1, p2) => {
    const inv = 1 - u;
    return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
  };
  const evalDerivX = (u) => {
    const inv = 1 - u;
    return 3 * inv * inv * x1 + 6 * inv * u * (x2 - x1) + 3 * u * u * (1 - x2);
  };

  let u = clamped;
  for (let i = 0; i < 6; i += 1) {
    const err = evalBez(u, x1, x2) - clamped;
    if (Math.abs(err) < 1e-5) break;
    const d = evalDerivX(u);
    if (Math.abs(d) < 1e-5) break;
    u -= err / d;
  }
  if (u < 0 || u > 1 || Number.isNaN(u)) {
    let lo = 0;
    let hi = 1;
    u = clamped;
    for (let i = 0; i < 14; i += 1) {
      const x = evalBez(u, x1, x2);
      if (Math.abs(x - clamped) < 1e-5) break;
      if (clamped > x) lo = u;
      else hi = u;
      u = 0.5 * (lo + hi);
    }
  }
  return evalBez(Math.max(0, Math.min(1, u)), y1, y2);
}

const easeSmooth = (t) => cubicBezier(0.25, 0.1, 0.25, 1, t);
const easeCrashZoom = (t) => cubicBezier(0.85, 0, 0.15, 1, t);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function createSoftParticleTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = size * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x + 0.5 - half) / half;
      const dy = (y + 0.5 - half) / half;
      const d = Math.sqrt(dx * dx + dy * dy);
      const alpha = clamp01(1 - d);
      const glow = Math.pow(alpha, 2.2);
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = Math.round(220 + 35 * glow);
      data[idx + 2] = Math.round(130 + 115 * glow);
      data[idx + 3] = Math.round(255 * glow);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

function createTrailShaderMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uHead: { value: -0.2 },
      uTailLength: { value: 0.34 },
      uOpacity: { value: 0.0 },
      uColorCore: { value: new THREE.Color(0xfff6d1) },
      uColorTail: { value: new THREE.Color(0xf5a623) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uHead;
      uniform float uTailLength;
      uniform float uOpacity;
      uniform vec3 uColorCore;
      uniform vec3 uColorTail;
      varying vec2 vUv;

      void main() {
        float distBehind = uHead - vUv.x;
        if (distBehind < 0.0 || distBehind > uTailLength) discard;
        float norm = 1.0 - (distBehind / uTailLength);
        float tipGlow = smoothstep(0.75, 1.0, norm);
        float alpha = pow(norm, 2.0) * uOpacity;
        vec3 col = mix(uColorTail, uColorCore, tipGlow);
        gl_FragColor = vec4(col * (1.2 + tipGlow * 1.4), alpha);
      }
    `
  });
}

function createFloorGridMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uOpacity: { value: 0.0 },
      uGoldBoost: { value: 0.0 }
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uGoldBoost;
      varying vec3 vWorld;

      void main() {
        vec2 coord = vWorld.xz * 0.78;
        vec2 grid = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
        float line = min(grid.x, grid.y);
        float gridMask = 1.0 - min(line, 1.0);

        float dist = length(vWorld.xz);
        float radialFade = exp(-dist * 0.125);
        float centerPool = exp(-dist * 0.42);

        vec3 lineCol = mix(vec3(0.14, 0.28, 0.58), vec3(0.85, 0.65, 0.25), uGoldBoost * centerPool);
        vec3 floorGlow = vec3(0.05, 0.11, 0.26) * centerPool * 0.45;
        vec3 finalCol = lineCol * gridMask * 0.42 + floorGlow;
        float alpha = clamp((gridMask * 0.55 + centerPool * 0.25) * radialFade * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(finalCol, alpha);
      }
    `
  });
}

export const CinematicIntro = ({ onComplete }) => {
  const hostRef = useRef(null);
  const flareRef = useRef(null);
  const streakRef = useRef(null);

  const [exiting, setExiting] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(() => {
    if (typeof window === 'undefined') return 'none';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'reduced';
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl') || probe.getContext('experimental-webgl');
      if (!gl) return 'no-webgl';
    } catch {
      return 'no-webgl';
    }
    return 'none';
  });

  const finishedRef = useRef(false);

  const finishIntro = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setExiting(true);
    window.setTimeout(() => {
      onComplete?.();
    }, 450);
  }, [onComplete]);

  // Esc key skip support
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        finishIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finishIntro]);

  // Lightweight fallback auto-completion (reduced-motion or WebGL unavailable)
  useEffect(() => {
    if (fallbackMode === 'none') return undefined;
    const ms = fallbackMode === 'reduced' ? 250 : 1800;
    const timer = window.setTimeout(finishIntro, ms);
    return () => window.clearTimeout(timer);
  }, [fallbackMode, finishIntro]);

  // Full Three.js 3D Cinematic Scene
  useEffect(() => {
    if (fallbackMode !== 'none') return undefined;
    const host = hostRef.current;
    if (!host) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
      });
    } catch {
      queueMicrotask(() => setFallbackMode('no-webgl'));
      return undefined;
    }

    const isNarrow = window.innerWidth < 768;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isNarrow ? 1.5 : 1.85));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x030816);
    scene.fog = new THREE.FogExp2(0x03091a, 0.032);

    // Studio metallic reflection map via PMREMGenerator + RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(window.innerWidth, 1) / Math.max(window.innerHeight, 1),
      0.04,
      80
    );
    camera.position.set(0, 0.42, 11.4);

    // Disposables registry
    const geometries = [];
    const materials = [];
    const textures = [];

    // 1. MVR 3D Metallic Logo (Immediate geometry + live GLB enhancement when loaded)
    const brushedTex = createBrushedMetalTexture();
    textures.push(brushedTex);
    const { silverMaterial, goldMaterial } = createMvrMaterials(brushedTex);
    materials.push(silverMaterial, goldMaterial);

    const logoContainer = new THREE.Group();
    scene.add(logoContainer);

    const procedural = createMvrLogoGroup({ withBrushedTexture: false });
    procedural.group.traverse((child) => {
      if (child.isMesh) {
        child.material = [silverMaterial, goldMaterial];
      }
    });
    geometries.push(...procedural.geometries);
    procedural.silverMaterial.dispose();
    procedural.goldMaterial.dispose();
    logoContainer.add(procedural.group);

    let vTargetWorldPos = new THREE.Vector3(V_CENTER.x, V_CENTER.y, V_CENTER.z);

    // Load optimized /models/mvr-logo.glb asynchronously and hot-swap cleanly if available
    let disposed = false;
    const gltfLoader = new GLTFLoader();
    gltfLoader.load(
      MODEL_URL,
      (gltf) => {
        if (disposed || !gltf?.scene) return;
        gltf.scene.traverse((child) => {
          if (child.isMesh) {
            if (child.geometry) geometries.push(child.geometry);
            if (Array.isArray(child.material)) {
              child.material = [silverMaterial, goldMaterial];
            } else {
              const name = String(child.material?.name || '');
              child.material = name.toLowerCase().includes('gold') ? goldMaterial : silverMaterial;
            }
          } else if (child.name === 'V_Center_Target') {
            vTargetWorldPos.copy(child.position);
          }
        });
        logoContainer.remove(procedural.group);
        logoContainer.add(gltf.scene);
      },
      undefined,
      () => {
        // Keep procedural Three.js geometry gracefully if GLB request fails
      }
    );

    // 2. Perspective Navy Grid Floor
    const floorGeo = new THREE.PlaneGeometry(48, 48);
    const floorMat = createFloorGridMaterial();
    geometries.push(floorGeo);
    materials.push(floorMat);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -1.22;
    scene.add(floorMesh);

    // 3. Volumetric Light Rays (layered additive soft shafts radiating behind MVR)
    const rayGroup = new THREE.Group();
    rayGroup.position.set(0, 0.25, -2.6);
    scene.add(rayGroup);

    const rayMaterial = new THREE.MeshBasicMaterial({
      color: 0x2f64c8,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    materials.push(rayMaterial);

    const rayAngles = [-0.55, -0.32, -0.14, 0.08, 0.28, 0.5];
    rayAngles.forEach((angle, i) => {
      const coneGeo = new THREE.ConeGeometry(1.1 + (i % 2) * 0.45, 9.5, 24, 1, true);
      geometries.push(coneGeo);
      const cone = new THREE.Mesh(coneGeo, rayMaterial);
      cone.position.set(angle * 1.4, 1.9, -0.6 - (i % 3) * 0.35);
      cone.rotation.z = angle;
      cone.rotation.x = 0.2;
      rayGroup.add(cone);
    });

    // 4. Cinematic Lighting Rig
    const ambientBlue = new THREE.AmbientLight(0x162a56, 0.4);
    scene.add(ambientBlue);

    const blueBackSpot = new THREE.SpotLight(0x3b82f6, 0, 26, Math.PI * 0.36, 0.85, 1.2);
    blueBackSpot.position.set(0, 2.2, -5.8);
    blueBackSpot.target.position.set(0, 0, 0);
    scene.add(blueBackSpot, blueBackSpot.target);

    const keyGoldSpot = new THREE.SpotLight(0xffe0a3, 0, 24, Math.PI * 0.28, 0.7, 1.0);
    keyGoldSpot.position.set(-4.5, 2.4, 5.8);
    keyGoldSpot.target.position.set(0, 0, 0);
    scene.add(keyGoldSpot, keyGoldSpot.target);

    const rimSilverSpot = new THREE.DirectionalLight(0xdce8ff, 0);
    rimSilverSpot.position.set(3.5, 4.2, 4.5);
    scene.add(rimSilverSpot);

    const vCoreLight = new THREE.PointLight(0xffcb57, 0, 6.5, 1.4);
    vCoreLight.position.set(V_CENTER.x, V_CENTER.y, 0.38);
    scene.add(vCoreLight);

    // 5. Golden Energy Trails (Scene 3 orbiting -> Scene 4 converging into V-center)
    const curve1Pts = [];
    const curve2Pts = [];
    const steps = 40;
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const angle1 = u * Math.PI * 2.55 - 0.6;
      const shrink1 = u < 0.58 ? 1.0 : 1.0 - Math.pow((u - 0.58) / 0.42, 1.4) * 0.96;
      curve1Pts.push(
        new THREE.Vector3(
          Math.cos(angle1) * 3.05 * shrink1 + V_CENTER.x * (1 - shrink1),
          Math.sin(angle1 * 1.4) * 0.95 * shrink1 + V_CENTER.y * (1 - shrink1),
          Math.sin(angle1) * 1.35 * shrink1 + 0.1 * (1 - shrink1)
        )
      );

      const angle2 = u * Math.PI * 2.45 + Math.PI * 0.85;
      const shrink2 = u < 0.56 ? 1.0 : 1.0 - Math.pow((u - 0.56) / 0.44, 1.4) * 0.96;
      curve2Pts.push(
        new THREE.Vector3(
          Math.cos(angle2) * 2.75 * shrink2 + V_CENTER.x * (1 - shrink2),
          -Math.sin(angle2 * 1.25) * 0.88 * shrink2 + V_CENTER.y * (1 - shrink2),
          Math.sin(angle2) * 1.15 * shrink2 + 0.1 * (1 - shrink2)
        )
      );
    }

    const curve1 = new THREE.CatmullRomCurve3(curve1Pts);
    const curve2 = new THREE.CatmullRomCurve3(curve2Pts);
    const tubeGeo1 = new THREE.TubeGeometry(curve1, 140, 0.022, 8, false);
    const tubeGeo2 = new THREE.TubeGeometry(curve2, 140, 0.018, 8, false);
    const trailMat1 = createTrailShaderMaterial();
    const trailMat2 = createTrailShaderMaterial();
    geometries.push(tubeGeo1, tubeGeo2);
    materials.push(trailMat1, trailMat2);

    const trailMesh1 = new THREE.Mesh(tubeGeo1, trailMat1);
    const trailMesh2 = new THREE.Mesh(tubeGeo2, trailMat2);
    scene.add(trailMesh1, trailMesh2);

    // 6. Floating Golden Particles + V-Center Core Halo
    const particleTex = createSoftParticleTexture();
    textures.push(particleTex);

    const dustCount = isNarrow ? 120 : 220;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i += 1) {
      const r = 1.4 + ((i * 73) % 100) * 0.055;
      const theta = i * 2.399963;
      dustPositions[i * 3] = Math.cos(theta) * r * 1.35;
      dustPositions[i * 3 + 1] = (((i * 37) % 100) / 100 - 0.45) * 3.8;
      dustPositions[i * 3 + 2] = Math.sin(theta) * r * 0.9 + 0.5;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      map: particleTex,
      color: 0xffd369,
      size: 0.095,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    geometries.push(dustGeo);
    materials.push(dustMat);
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    // Trail spark followers (particles concentrated behind trail heads)
    const sparkCount = isNarrow ? 36 : 64;
    const sparkPositions = new Float32Array(sparkCount * 3);
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
    const sparkMat = new THREE.PointsMaterial({
      map: particleTex,
      color: 0xffe8a3,
      size: 0.12,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    geometries.push(sparkGeo);
    materials.push(sparkMat);
    const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
    scene.add(sparkPoints);

    // Glowing V-Center orb sprite inside V intersection
    const coreSpriteMat = new THREE.SpriteMaterial({
      map: particleTex,
      color: 0xffd76a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    materials.push(coreSpriteMat);
    const vCoreSprite = new THREE.Sprite(coreSpriteMat);
    vCoreSprite.position.set(V_CENTER.x, V_CENTER.y, 0.06);
    vCoreSprite.scale.set(0.3, 0.3, 1);
    scene.add(vCoreSprite);

    // Animation Loop across Scenes 1–5
    const lookTarget = new THREE.Vector3(0, 0.02, 0);
    const tmpPt = new THREE.Vector3();
    let rafId = 0;
    const startMs = performance.now();

    const resize = () => {
      const w = Math.max(window.innerWidth, 1);
      const h = Math.max(window.innerHeight, 1);
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', resize);

    const onContextLost = (e) => {
      e.preventDefault();
      cancelAnimationFrame(rafId);
      setFallbackMode('no-webgl');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const tick = (now) => {
      if (disposed) return;
      const elapsedSec = (now - startMs) / 1000;
      const elapsed = Math.min((elapsedSec / TOTAL_DURATION) * TIMELINE_DURATION, TIMELINE_DURATION);
      const aspect = camera.aspect || 1;
      // Pull initial wide shot slightly back on portrait mobile so full "MVR" stays framed
      const mobileWideFactor = aspect < 1 ? Math.min(2.35, 1.08 / Math.max(aspect, 0.42)) : 1.0;

      // Subtle ambient particle drift
      dustPoints.rotation.y = elapsed * 0.045;
      dustPoints.position.y = Math.sin(elapsed * 0.7) * 0.06;

      // --- SCENE 1 (0.0s - 0.8s): MVR Emergence ---
      if (elapsed <= 0.8) {
        const u = easeSmooth(elapsed / 0.8);
        floorMat.uniforms.uOpacity.value = lerp(0.0, 0.68, u);
        dustMat.opacity = lerp(0.0, 0.65, u);
        rayMaterial.opacity = lerp(0.0, 0.065, u);
        blueBackSpot.intensity = lerp(0, 42, u);
        ambientBlue.intensity = lerp(0.08, 0.55, u);
        keyGoldSpot.intensity = lerp(0, 26, Math.max(0, (u - 0.2) / 0.8));
        rimSilverSpot.intensity = lerp(0, 1.4, u);

        const s = lerp(0.92, 1.0, u);
        logoContainer.scale.set(s, s, s);
        camera.position.set(0, lerp(0.42, 0.18, u), lerp(11.4, 8.6, u) * mobileWideFactor);
        lookTarget.set(0, 0.02, 0);
      }
      // --- SCENE 2 (0.8s - 1.7s): Metallic Logo Reveal ---
      else if (elapsed <= 1.7) {
        const u = easeSmooth((elapsed - 0.8) / 0.9);
        floorMat.uniforms.uOpacity.value = 0.68;
        dustMat.opacity = 0.72;
        rayMaterial.opacity = lerp(0.065, 0.085, u);
        blueBackSpot.intensity = 42;
        keyGoldSpot.intensity = lerp(26, 52, u);
        keyGoldSpot.position.set(lerp(-4.5, 4.5, u), lerp(2.4, 1.8, u), 5.6);
        rimSilverSpot.intensity = lerp(1.4, 2.2, u);

        logoContainer.scale.set(1, 1, 1);
        camera.position.set(lerp(0, -0.55, u), lerp(0.18, 0.14, u), lerp(8.6, 7.1, u) * mobileWideFactor);
        lookTarget.set(0, lerp(0.02, 0.04, u), 0);
      }
      // --- SCENE 3 (1.7s - 2.65s): Golden Energy Movement ---
      else if (elapsed <= 2.65) {
        const u = (elapsed - 1.7) / 0.95;
        const eu = easeSmooth(u);
        floorMat.uniforms.uGoldBoost.value = lerp(0.0, 0.65, eu);
        keyGoldSpot.position.set(lerp(4.5, -1.2, eu), 2.1, 5.4);
        rayMaterial.color.setHex(0x3a6ed8).lerp(new THREE.Color(0xc89232), eu * 0.45);
        rayMaterial.opacity = 0.09;

        const trailProg = lerp(-0.04, 0.62, u);
        trailMat1.uniforms.uOpacity.value = lerp(0.0, 1.0, clamp01(u * 4));
        trailMat2.uniforms.uOpacity.value = lerp(0.0, 0.9, clamp01(u * 4));
        trailMat1.uniforms.uHead.value = trailProg;
        trailMat2.uniforms.uHead.value = trailProg * 0.95;

        sparkMat.opacity = clamp01(u * 3) * 0.9;
        const halfSparks = Math.floor(sparkCount / 2);
        for (let i = 0; i < sparkCount; i += 1) {
          const isFirst = i < halfSparks;
          const idx = isFirst ? i : i - halfSparks;
          const baseProg = isFirst ? trailProg : trailProg * 0.95;
          const sampleU = clamp01(baseProg - (idx / halfSparks) * 0.24);
          (isFirst ? curve1 : curve2).getPointAt(sampleU, tmpPt);
          const jitter = 0.055 * Math.sin(i * 12.7 + elapsed * 10);
          sparkPositions[i * 3] = tmpPt.x + jitter;
          sparkPositions[i * 3 + 1] = tmpPt.y + Math.cos(i * 9.3 + elapsed * 8) * 0.05;
          sparkPositions[i * 3 + 2] = tmpPt.z + jitter;
        }
        sparkGeo.attributes.position.needsUpdate = true;

        camera.position.set(
          lerp(-0.55, 0.62, eu),
          lerp(0.14, 0.24, eu),
          lerp(7.1, 6.1, eu) * lerp(mobileWideFactor, Math.max(1, mobileWideFactor * 0.9), eu)
        );
        lookTarget.set(0, 0.05, 0);
      }
      // --- SCENE 4 (2.65s - 3.35s): Cinematic V Focus ---
      else if (elapsed <= 3.35) {
        const u = (elapsed - 2.65) / 0.7;
        const eu = easeSmooth(u);
        const startZ = 6.1 * Math.max(1, mobileWideFactor * 0.9);
        const endZ = 4.05 * Math.max(1, mobileWideFactor * 0.65);

        camera.position.set(
          lerp(0.62, vTargetWorldPos.x, eu),
          lerp(0.24, vTargetWorldPos.y + 0.02, eu),
          lerp(startZ, endZ, eu)
        );
        lookTarget.set(
          vTargetWorldPos.x,
          lerp(0.05, vTargetWorldPos.y, eu),
          vTargetWorldPos.z
        );

        const trailProg = lerp(0.62, 1.08, u);
        trailMat1.uniforms.uHead.value = trailProg;
        trailMat2.uniforms.uHead.value = trailProg * 0.98;
        trailMat1.uniforms.uOpacity.value = lerp(1.0, 0.55, Math.max(0, (u - 0.6) / 0.4));
        trailMat2.uniforms.uOpacity.value = lerp(0.9, 0.5, Math.max(0, (u - 0.6) / 0.4));

        const halfSparks = Math.floor(sparkCount / 2);
        for (let i = 0; i < sparkCount; i += 1) {
          const isFirst = i < halfSparks;
          const idx = isFirst ? i : i - halfSparks;
          const sampleU = clamp01(trailProg - (idx / halfSparks) * 0.2);
          (isFirst ? curve1 : curve2).getPointAt(sampleU, tmpPt);
          sparkPositions[i * 3] = tmpPt.x;
          sparkPositions[i * 3 + 1] = tmpPt.y;
          sparkPositions[i * 3 + 2] = tmpPt.z;
        }
        sparkGeo.attributes.position.needsUpdate = true;
        sparkMat.opacity = lerp(0.9, 0.4, u);

        // Awaken concentrated golden energy at the V-center
        vCoreLight.intensity = lerp(0, 14, eu);
        coreSpriteMat.opacity = lerp(0, 0.72, eu);
        const coreSize = lerp(0.3, 0.85, eu);
        vCoreSprite.scale.set(coreSize, coreSize, 1);
        rayMaterial.color.setHex(0xe5ac42);
        rayMaterial.opacity = lerp(0.09, 0.13, eu);
        floorMat.uniforms.uGoldBoost.value = lerp(0.65, 1.0, eu);
      }
      // --- SCENE 5 (3.35s - 4.2s): Smooth Cinematic Crash Zoom into V-Centre ---
      else {
        const u = clamp01((elapsed - 3.35) / 0.85);
        const cz = easeCrashZoom(u);
        const startZ = 4.05 * Math.max(1, mobileWideFactor * 0.65);

        // Lock camera precisely on V_CENTER axis and crash-zoom through the V intersection
        camera.position.set(
          vTargetWorldPos.x,
          lerp(vTargetWorldPos.y + 0.02, vTargetWorldPos.y, cz),
          lerp(startZ, -0.45, cz)
        );
        camera.fov = lerp(40, 62, cz);
        camera.updateProjectionMatrix();
        lookTarget.set(vTargetWorldPos.x, vTargetWorldPos.y, -2.5);

        vCoreLight.intensity = lerp(14, 48, cz);
        coreSpriteMat.opacity = lerp(0.72, 1.0, clamp01(u * 2));
        const burstScale = lerp(0.85, 3.6, cz);
        vCoreSprite.scale.set(burstScale, burstScale, 1);
        trailMat1.uniforms.uOpacity.value = lerp(0.55, 0.0, clamp01(u * 2.5));
        trailMat2.uniforms.uOpacity.value = lerp(0.5, 0.0, clamp01(u * 2.5));
        sparkMat.opacity = lerp(0.4, 0.0, clamp01(u * 2.5));

        // Controlled golden flare + seamless transition bloom into Homepage
        const bloom = clamp01((u - 0.52) / 0.44);
        const smoothBloom = easeSmooth(bloom);
        if (flareRef.current) {
          flareRef.current.style.opacity = String(smoothBloom);
          flareRef.current.style.transform = `scale(${lerp(0.65, 1.4, smoothBloom)})`;
        }
        if (streakRef.current) {
          const streakVis = Math.sin(clamp01((u - 0.35) / 0.55) * Math.PI);
          streakRef.current.style.opacity = String(streakVis * 0.92);
          streakRef.current.style.transform = `translate(-50%, -50%) scaleX(${lerp(0.25, 1.15, cz)})`;
        }
      }

      camera.lookAt(lookTarget);
      renderer.render(scene, camera);

      if (elapsedSec >= TOTAL_DURATION) {
        finishIntro();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    // Absolute safety guard so the overlay can never stall indefinitely
    const maxSafetyTimer = window.setTimeout(finishIntro, 4500);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(maxSafetyTimer);
      window.removeEventListener('resize', resize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [fallbackMode, finishIntro]);

  return (
    <div
      className={`mvr-cinematic-intro-overlay ${exiting ? 'is-exiting' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="MVR 3D Brand Intro"
    >
      {fallbackMode === 'none' ? (
        <div className="mvr-intro-webgl-host" ref={hostRef} aria-hidden="true" />
      ) : (
        <div className="mvr-intro-fallback-stage" aria-hidden="true">
          <div className={`mvr-intro-fallback-logo ${fallbackMode === 'reduced' ? 'reduced' : ''}`}>
            MVR
          </div>
        </div>
      )}

      <div className="mvr-intro-anamorphic-streak" ref={streakRef} aria-hidden="true" />
      <div className="mvr-intro-flare-bloom" ref={flareRef} aria-hidden="true" />

      <button
        type="button"
        className="mvr-intro-skip-btn"
        onClick={finishIntro}
        aria-label="Skip 3D intro and enter homepage"
      >
        <span>Skip Intro</span>
        <span aria-hidden="true">&rarr;</span>
      </button>
    </div>
  );
};

export default CinematicIntro;
