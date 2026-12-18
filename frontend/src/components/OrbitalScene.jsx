import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

// Decorative only: text and actions remain usable without WebGL.
export default function OrbitalScene({ enabled }) {
  const hostRef = useRef(null);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power' });
    } catch { return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    camera.position.z = 8;
    const sculpture = new THREE.Group();
    sculpture.rotation.set(0.45, -0.4, -0.25);
    scene.add(sculpture);
    const geometries = [];
    const materials = [];
    const makeRing = (radius, color, rotation) => {
      const geometry = new THREE.TorusGeometry(radius, 0.014, 8, 120);
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72 });
      geometries.push(geometry); materials.push(material);
      const ring = new THREE.Mesh(geometry, material);
      ring.rotation.set(...rotation);
      sculpture.add(ring);
    };
    makeRing(2.05, 0xe2c28b, [0, 0, 0]);
    makeRing(2.12, 0xf5b800, [1.2, 0.35, 0.2]);
    makeRing(2.28, 0xe2c28b, [0.35, 1.05, 0]);
    const coreGeometry = new THREE.IcosahedronGeometry(0.34, 0);
    const coreMaterial = new THREE.MeshStandardMaterial({ color: 0xd9bb87, metalness: 0.75, roughness: 0.26 });
    geometries.push(coreGeometry); materials.push(coreMaterial);
    const core = new THREE.Mesh(coreGeometry, coreMaterial);
    core.position.set(1.8, 0.7, 0.2);
    sculpture.add(core);
    scene.add(new THREE.HemisphereLight(0xffedcb, 0x070d1e, 3));
    const light = new THREE.DirectionalLight(0xffe5b1, 5);
    light.position.set(2, 4, 5); scene.add(light);
    const pointsGeometry = new THREE.BufferGeometry();
    const positions = [];
    for (let index = 0; index < 90; index++) {
      const angle = index * 2.399963;
      const radius = 2.35 + (index % 7) * 0.15;
      positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius, Math.sin(index * 1.3) * 1.2);
    }
    pointsGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const pointsMaterial = new THREE.PointsMaterial({ color: 0xffd043, size: 0.022, transparent: true, opacity: 0.65 });
    geometries.push(pointsGeometry); materials.push(pointsMaterial);
    scene.add(new THREE.Points(pointsGeometry, pointsMaterial));

    let frame = 0;
    let visible = true;
    let contextLost = false;
    let lastTime = 0;
    let phase = 0;
    const pointer = { x: 0, y: 0 };
    const render = () => renderer.render(scene, camera);
    function tick(time) {
      frame = 0;
      if (!enabled || !visible || document.hidden || contextLost) return;
      if (!lastTime) lastTime = time;
      phase += Math.min((time - lastTime) / 1000, 0.05);
      lastTime = time;
      sculpture.rotation.y = -0.4 + phase * 0.09 + pointer.x * 0.15;
      sculpture.rotation.x += (0.45 + pointer.y * 0.15 - sculpture.rotation.x) * 0.045;
      core.rotation.y = phase * 0.35;
      render();
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame); frame = 0; lastTime = 0;
      if (!contextLost) render();
      if (enabled && visible && !document.hidden && !contextLost) frame = requestAnimationFrame(tick);
    }
    const resize = () => {
      const { width, height } = host.getBoundingClientRect();
      renderer.setSize(Math.max(width, 1), Math.max(height, 1));
      camera.aspect = Math.max(width, 1) / Math.max(height, 1);
      camera.updateProjectionMatrix(); sync();
    };
    const pointerMove = event => {
      if (!enabled || event.pointerType === 'touch') return;
      const rect = host.getBoundingClientRect();
      pointer.x = (event.clientX - rect.left) / rect.width - 0.5;
      pointer.y = (event.clientY - rect.top) / rect.height - 0.5;
    };
    const surface = host.closest('.mvr-portrait-stage');
    surface?.addEventListener('pointermove', pointerMove, { passive: true });
    const observer = new ResizeObserver(resize); observer.observe(host);
    const intersection = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; sync(); });
    intersection.observe(host);
    const lost = event => { event.preventDefault(); contextLost = true; cancelAnimationFrame(frame); };
    const restored = () => { contextLost = false; sync(); };
    renderer.domElement.addEventListener('webglcontextlost', lost);
    renderer.domElement.addEventListener('webglcontextrestored', restored);
    document.addEventListener('visibilitychange', sync);
    resize();
    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); intersection.disconnect();
      document.removeEventListener('visibilitychange', sync);
      surface?.removeEventListener('pointermove', pointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      renderer.domElement.removeEventListener('webglcontextrestored', restored);
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [enabled]);
  return <div className="mvr-orbital-canvas" ref={hostRef} aria-hidden="true" />;
}
