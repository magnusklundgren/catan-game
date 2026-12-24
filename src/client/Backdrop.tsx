import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { LAYOUTS, makeBoard } from '../shared/board.ts';
import { seeded } from '../shared/random.ts';
import { boardModel } from '../render/boardModel.ts';
import { sea } from '../render/sea.ts';
import { Stage } from '../render/stage.ts';
import { Scene } from './scene.ts';

/** An island turning slowly behind the front page and the lobby. */
export function Backdrop() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stage: Stage | null = null;
    let off = false;
    void Scene.ready().then(() => {
      if (off || !host.current) return;
      stage = new Stage(host.current);
      stage.controls.enabled = false;
      const seed = Math.floor(Math.random() * 1e6);
      const board = makeBoard(LAYOUTS.small, seeded(seed));
      stage.content.add(sea(board, stage.time), boardModel(board, seed));
      stage.setReach(7);
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const angle = Math.random() * 6;
      const s = stage;
      const look = (t: number) => s.view(angle + t * 0.03, 0.95, Math.max(15, s.distanceFor(9, 7)), new THREE.Vector3(0, 0, 0), false);
      look(0);
      s.onTick = (now) => {
        if (!still) look(now);
        return false;
      };
    });
    return () => {
      off = true;
      if (!stage) return;
      stage.renderer.setAnimationLoop(null);
      stage.clear();
      stage.renderer.dispose();
      stage.renderer.domElement.remove();
    };
  }, []);
  return <div className="backdrop" ref={host} />;
}
