import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useScene } from './runtime.ts';

const INTERVAL = 1 / 20;

/**
 * The sun and the furniture don't move, so shadows are redrawn only for the characters, 20 times
 * a second, and not at all in an empty office.
 */
export function ShadowThrottle() {
  const { crowd, config } = useScene();
  const gl = useThree((s) => s.gl);
  const wait = useRef(0);
  const settle = useRef(0);

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    // Textures, furniture and the light itself arrive over the first frames.
    settle.current = 30;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, config]);

  useFrame((_, delta) => {
    wait.current -= delta;
    if (crowd.size > 0) settle.current = Math.max(settle.current, 2);
    if (settle.current <= 0 || wait.current > 0) return;
    settle.current--;
    wait.current = INTERVAL;
    gl.shadowMap.needsUpdate = true;
  });
  return null;
}
