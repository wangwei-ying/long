// 民居试点：用 Blender 烘焙好的模型（tools/blender/）替换程序生成的民居主体。
// 每级一个 glb：main（一张烘焙图集）、lod（远景减面版）、glow_window / glow_lantern（换回会发光的材质）。
// 加载失败或切换到「程序」时，退回原来的程序建模。
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { applyDetail } from './materials.js';

export const houseArt = { mode: 'baked', levels: null, error: null, bytes: 0 };
export const LOD_DIST = 26;

export async function loadHouseArt() {
  const loader = new GLTFLoader();
  const levels = [];
  for (let L = 0; L <= 7; L++) {
    const src = (typeof window !== 'undefined' && window.__ASSETS?.[`houses/house${L}.glb`]) || `assets/houses/house${L}.glb`;
    const res = await fetch(src);
    if (!res.ok) throw new Error(`${src}: ${res.status}`);
    const buf = await res.arrayBuffer();
    houseArt.bytes += buf.byteLength;
    const gltf = await loader.parseAsync(buf, '');
    const get = n => gltf.scene.getObjectByName(n);
    const main = get('main'), lod = get('lod');
    const map = main.material.map;
    map.anisotropy = 4;
    const baked = main.material;
    const mat = new THREE.MeshStandardMaterial({ map, normalMap: baked.normalMap || null, roughness: 0.85, metalness: 0 });
    if (baked.normalMap) { mat.normalScale.copy(baked.normalScale); baked.normalMap.anisotropy = 4; }
    applyDetail(mat, 'plain'); // 和其他建筑一样带油画笔触、随画风切换
    const glow = [];
    gltf.scene.traverse(o => { if (o.isMesh && o.name.startsWith('glow_')) glow.push({ key: o.name.slice(5), geo: o.geometry }); });
    levels[L] = { main: main.geometry, lod: lod.geometry, mat, glow };
  }
  houseArt.levels = levels;
}

export const useBakedHouses = () => houseArt.mode === 'baked' && !!houseArt.levels;
