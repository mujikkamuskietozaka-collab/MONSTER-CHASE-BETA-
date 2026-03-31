import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Sky, PointerLockControls, Html, SpotLight } from '@react-three/drei';
import { useGameStore } from './store';
import { useEffect, useRef, useState, useMemo } from 'react';
import * as THREE from 'three';

const SPEED = 2.4;
const SPRINT_MULT = 1.4;
const MONSTER_MULT = 1.1;
const VISION_RANGE = 15;
const VISION_ANGLE = Math.PI / 6; // 30 degrees half-angle
const MONSTER_SENSE_RANGE = 20;

const OBSTACLES = Array.from({ length: 20 }).map((_, i) => ({
  x: (i * 13 % 40) - 20,
  z: (i * 17 % 40) - 20,
  size: 4
})).filter(obs => Math.abs(obs.x) > 5 || Math.abs(obs.z) > 5); // Ensure spawn area is clear

// AI Helpers
function hasLOS(from: {x: number, z: number}, to: {x: number, z: number}) {
  const dist = Math.sqrt(Math.pow(from.x - to.x, 2) + Math.pow(from.z - to.z, 2));
  const steps = Math.ceil(dist * 2);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const checkX = from.x + (to.x - from.x) * t;
    const checkZ = from.z + (to.z - from.z) * t;
    for (const obs of OBSTACLES) {
      const half = obs.size / 2 + 0.2; // Add small buffer
      if (checkX > obs.x - half && checkX < obs.x + half &&
          checkZ > obs.z - half && checkZ < obs.z + half) {
        return false;
      }
    }
  }
  return true;
}

function findCover(bot: {x: number, z: number}, monster: {x: number, z: number}) {
  const samples = 8;
  const radius = 6;
  let bestCover = null;
  let bestDist = -1;

  for (let i = 0; i < samples; i++) {
    const angle = (i / samples) * Math.PI * 2;
    const testX = bot.x + Math.sin(angle) * radius;
    const testZ = bot.z + Math.cos(angle) * radius;
    
    if (testX < -24 || testX > 24 || testZ < -24 || testZ > 24) continue;

    let inObs = false;
    for (const obs of OBSTACLES) {
      const half = obs.size / 2 + 0.5;
      if (testX > obs.x - half && testX < obs.x + half && testZ > obs.z - half && testZ < obs.z + half) {
        inObs = true;
        break;
      }
    }
    if (inObs) continue;

    if (!hasLOS({x: testX, z: testZ}, monster)) {
      const distToMonster = Math.sqrt(Math.pow(testX - monster.x, 2) + Math.pow(testZ - monster.z, 2));
      if (distToMonster > bestDist) {
        bestDist = distToMonster;
        bestCover = { x: testX, z: testZ };
      }
    }
  }
  return bestCover;
}

function getAvoidanceDir(pos: {x: number, z: number}, targetDir: {x: number, z: number}) {
  const checkDist = 2;
  const checkX = pos.x + targetDir.x * checkDist;
  const checkZ = pos.z + targetDir.z * checkDist;
  
  let collision = false;
  for (const obs of OBSTACLES) {
    const half = obs.size / 2 + 0.5;
    if (checkX > obs.x - half && checkX < obs.x + half &&
        checkZ > obs.z - half && checkZ < obs.z + half) {
      collision = true;
      break;
    }
  }

  if (!collision) return targetDir;

  // Try rotating the direction to find a clear path
  for (let angle = 0.5; angle < Math.PI; angle += 0.5) {
    for (const sign of [1, -1]) {
      const newAngle = Math.atan2(targetDir.x, targetDir.z) + angle * sign;
      const newDir = { x: Math.sin(newAngle), z: Math.cos(newAngle) };
      const nextX = pos.x + newDir.x * checkDist;
      const nextZ = pos.z + newDir.z * checkDist;
      
      let hit = false;
      for (const obs of OBSTACLES) {
        const half = obs.size / 2 + 0.5;
        if (nextX > obs.x - half && nextX < obs.x + half &&
            nextZ > obs.z - half && nextZ < obs.z + half) {
          hit = true;
          break;
        }
      }
      if (!hit) return newDir;
    }
  }
  return targetDir;
}

function PlayerController() {
  const { camera } = useThree();
  const updatePosition = useGameStore(state => state.updatePosition);
  const catchPlayer = useGameStore(state => state.catchPlayer);
  const revivePlayer = useGameStore(state => state.revivePlayer);
  const myId = useGameStore(state => state.myId);
  const players = useGameStore(state => state.players);
  const coins = useGameStore(state => state.coins);
  const collectCoin = useGameStore(state => state.collectCoin);
  
  const me = myId ? players[myId] : null;
  
  const moveState = useRef({ forward: false, backward: false, left: false, right: false, sprint: false });
  const velocity = useRef(new THREE.Vector3());
  const direction = useRef(new THREE.Vector3());
  const playerPos = useRef(new THREE.Vector3(0, 1, 0));
  const lastMeId = useRef<string | null>(null);

  // Sync player position when joining or respawning
  useEffect(() => {
    if (me) {
      if (me.id !== lastMeId.current || (me.state === 'ALIVE' && playerPos.current.y < 0)) {
        playerPos.current.set(me.x, me.y, me.z);
        lastMeId.current = me.id;
      }
    }
  }, [me?.id, me?.state]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'KeyW': moveState.current.forward = true; break;
        case 'KeyS': moveState.current.backward = true; break;
        case 'KeyA': moveState.current.left = true; break;
        case 'KeyD': moveState.current.right = true; break;
        case 'ShiftLeft': moveState.current.sprint = true; break;
        case 'Space': 
          if (!me || me.state === 'DEAD') return;
          if (me.role === 'MONSTER') {
            Object.values(players).forEach(p => {
              if (p.id !== myId && p.role === 'SURVIVOR' && p.state === 'ALIVE') {
                const dist = playerPos.current.distanceTo(new THREE.Vector3(p.x, p.y, p.z));
                if (dist < 6) catchPlayer(p.id);
              }
            });
          } else {
            Object.values(players).forEach(p => {
              if (p.id !== myId && p.role === 'SURVIVOR' && p.state === 'DEAD') {
                const dist = playerPos.current.distanceTo(new THREE.Vector3(p.x, p.y, p.z));
                if (dist < 6) revivePlayer(p.id);
              }
            });
          }
          break;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'KeyW': moveState.current.forward = false; break;
        case 'KeyS': moveState.current.backward = false; break;
        case 'KeyA': moveState.current.left = false; break;
        case 'KeyD': moveState.current.right = false; break;
        case 'ShiftLeft': moveState.current.sprint = false; break;
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
    };
  }, [me, players, myId, catchPlayer, revivePlayer]);

  useFrame((state, delta) => {
    if (!me) return;

    if (me.state === 'DEAD') {
      // Look at ground or stay still
      camera.position.set(playerPos.current.x, 0.5, playerPos.current.z);
      return;
    }

    // Movement
    const speedMult = (me.role === 'MONSTER' ? MONSTER_MULT : 1) * (moveState.current.sprint ? SPRINT_MULT : 1) * (1 + (me.speedLevel || 0) * 0.1);
    const currentSpeed = SPEED * speedMult;

    direction.current.z = Number(moveState.current.forward) - Number(moveState.current.backward);
    direction.current.x = Number(moveState.current.right) - Number(moveState.current.left);
    direction.current.normalize();

    // Smoother movement with lerp
    const targetVelX = direction.current.x * currentSpeed;
    const targetVelZ = -direction.current.z * currentSpeed; // Forward is -Z in Three.js
    
    velocity.current.x = THREE.MathUtils.lerp(velocity.current.x, targetVelX, 10 * delta);
    velocity.current.z = THREE.MathUtils.lerp(velocity.current.z, targetVelZ, 10 * delta);

    const euler = new THREE.Euler(0, camera.rotation.y, 0, 'YXZ');
    const rotatedVelocity = velocity.current.clone().applyEuler(euler);

    const nextX = playerPos.current.x + rotatedVelocity.x * delta;
    const nextZ = playerPos.current.z + rotatedVelocity.z * delta;
    let canMoveX = true;
    let canMoveZ = true;
    const playerRadius = 0.5;

    for (const obs of OBSTACLES) {
      const obsHalf = obs.size / 2;
      
      // Check X movement
      if (
        nextX + playerRadius > obs.x - obsHalf &&
        nextX - playerRadius < obs.x + obsHalf &&
        playerPos.current.z + playerRadius > obs.z - obsHalf &&
        playerPos.current.z - playerRadius < obs.z + obsHalf
      ) {
        canMoveX = false;
      }

      // Check Z movement
      if (
        playerPos.current.x + playerRadius > obs.x - obsHalf &&
        playerPos.current.x - playerRadius < obs.x + obsHalf &&
        nextZ + playerRadius > obs.z - obsHalf &&
        nextZ - playerRadius < obs.z + obsHalf
      ) {
        canMoveZ = false;
      }
    }

    if (canMoveX) playerPos.current.x = nextX;
    else velocity.current.x = 0;
    
    if (canMoveZ) playerPos.current.z = nextZ;
    else velocity.current.z = 0;

    // Bounds
    playerPos.current.x = Math.max(-24, Math.min(24, playerPos.current.x));
    playerPos.current.z = Math.max(-24, Math.min(24, playerPos.current.z));

    // Update camera (Third person / Orbit)
    const distance = 8;
    const height = 3;
    
    // Calculate camera position based on its rotation (handled by PointerLockControls)
    // Using a more robust way to calculate offset to avoid rotation limits
    const offset = new THREE.Vector3(0, 0, distance);
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(camera.rotation.x, camera.rotation.y, 0, 'YXZ'));
    offset.applyQuaternion(quat);
    
    camera.position.copy(playerPos.current)
      .add(new THREE.Vector3(0, height, 0))
      .add(offset);

    // Send update
    updatePosition(playerPos.current.x, playerPos.current.y, playerPos.current.z, camera.rotation.y, 'IDLE');

    // Collect coins
    if (me.role === 'SURVIVOR') {
      Object.values(coins).forEach(coin => {
        const dist = playerPos.current.distanceTo(new THREE.Vector3(coin.x, coin.y, coin.z));
        if (dist < 2) collectCoin(coin.id);
      });
    }
  });

  const setLocked = useGameStore(state => state.setLocked);
  const isBotMode = useGameStore(state => state.isBotMode);
  const controlsRef = useRef<any>(null);

  useEffect(() => {
    const handler = () => {
      const state = useGameStore.getState();
      const myId = state.myId;
      const me = myId ? state.players[myId] : null;
      
      if (controlsRef.current && me && me.state !== 'DEAD') {
        try {
          controlsRef.current.lock();
        } catch (e) {
          console.error('Pointer lock failed:', e);
        }
      }
    };
    window.addEventListener('request-pointer-lock', handler);
    return () => window.removeEventListener('request-pointer-lock', handler);
  }, []);

  return me && me.state !== 'DEAD' ? (
    <PointerLockControls 
      ref={controlsRef}
      onLock={() => setLocked(true)}
      onUnlock={() => setLocked(false)}
    />
  ) : null;
}

function OtherPlayer({ player, isLocal, myId }: { player: any, isLocal?: boolean, myId: string | null }) {
  const localPlayer = useGameStore(state => myId ? state.players[myId] : null);
  const isMonster = player.role === 'MONSTER';
  const isDead = player.state === 'DEAD';
  const color = isMonster ? '#ef4444' : (isDead ? '#9ca3af' : '#3b82f6');
  const scale = isMonster ? [1.5, 1.5, 1.5] : [1, 1, 1];
  
  const rotation: [number, number, number] = isDead ? [-Math.PI / 2, 0, 0] : [0, player.rotation || 0, 0];
  const position: [number, number, number] = [player.x, isDead ? 0.25 : player.y, player.z];

  const targetRef = useRef<THREE.Object3D>(null);
  const groupRef = useRef<THREE.Group>(null);

  // Direct rotation sync for local player to avoid React state lag
  useFrame((state) => {
    if (isLocal && groupRef.current && !isDead) {
      // Use a more direct way to sync rotation and avoid conflicts with props
      groupRef.current.rotation.set(0, state.camera.rotation.y, 0);
    }
  });

  // Client-side visibility check
  const isVisible = useMemo(() => {
    if (isLocal) return true;
    if (!localPlayer) return true;
    
    // Rule: Survivors are invisible to the Monster unless in the vision cone
    if (localPlayer.role === 'MONSTER' && player.role === 'SURVIVOR') {
      const monsterPos = new THREE.Vector3(localPlayer.x, localPlayer.y, localPlayer.z);
      const survivorPos = new THREE.Vector3(player.x, player.y, player.z);
      const toSurvivor = survivorPos.clone().sub(monsterPos);
      const distance = toSurvivor.length();

      if (distance > VISION_RANGE) return false;

      // Monster forward vector (based on rotation)
      const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(0, localPlayer.rotation, 0));
      const dot = toSurvivor.normalize().dot(forward);
      
      // Check if within FOV angle
      return dot > Math.cos(VISION_ANGLE);
    }
    
    // Survivors see everyone normally
    return true;
  }, [localPlayer?.x, localPlayer?.z, localPlayer?.rotation, localPlayer?.role, player.x, player.z, player.role, isLocal]);

  if (!isVisible) return null;

  return (
    <group 
      ref={groupRef} 
      position={position} 
      rotation={isLocal ? undefined : rotation} 
      scale={scale as [number, number, number]}
    >
      <mesh castShadow position={[0, 1, 0]}>
        <boxGeometry args={[1, 2, 1]} />
        <meshStandardMaterial color={color} />
      </mesh>

      {/* Face indicator so we can see where the player is looking */}
      {!isDead && (
        <mesh position={[0, 1.6, -0.51]}>
          <planeGeometry args={[0.7, 0.2]} />
          <meshStandardMaterial color="#111" />
        </mesh>
      )}
      
      {/* Monster Spotlight Visual */}
      {isMonster && !isDead && (
        <group position={[0, 0.5, 0]}>
          <SpotLight
            distance={VISION_RANGE}
            angle={VISION_ANGLE}
            attenuation={5}
            anglePower={5}
            color="#ff0000"
            intensity={2}
            position={[0, 0, -0.5]}
            target={targetRef.current || undefined}
          />
          <object3D ref={targetRef} position={[0, 0, -5]} />
          {/* Visual Cone Mesh starting from the face */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -0.5 - VISION_RANGE / 2]}>
            <coneGeometry args={[Math.tan(VISION_ANGLE) * VISION_RANGE, VISION_RANGE, 32, 1, true]} />
            <meshBasicMaterial color="#ff0000" transparent opacity={0.3} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}

      {!isLocal && (
        <Html position={[0, 2.5, 0]} center>
          <div className="px-2 py-1 bg-black/50 text-white text-xs rounded whitespace-nowrap">
            {player.name}
          </div>
        </Html>
      )}
    </group>
  );
}

function Coins() {
  const coins = useGameStore(state => state.coins);
  const ref = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (ref.current) {
      ref.current.children.forEach((child, i) => {
        child.rotation.y += 0.05;
        child.position.y = 1 + Math.sin(state.clock.elapsedTime * 5 + i) * 0.2;
      });
    }
  });

  return (
    <group ref={ref}>
      {Object.values(coins).map((coin: any) => (
        <mesh key={coin.id} position={[coin.x, coin.y, coin.z]} castShadow>
          <boxGeometry args={[0.5, 0.5, 0.5]} />
          <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function Map() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[50, 50]} />
        <meshStandardMaterial color="#2d4c1e" />
      </mesh>
      
      <mesh position={[0, 5, -25]} receiveShadow castShadow>
        <boxGeometry args={[50, 10, 1]} />
        <meshStandardMaterial color="#374151" />
      </mesh>
      <mesh position={[0, 5, 25]} receiveShadow castShadow>
        <boxGeometry args={[50, 10, 1]} />
        <meshStandardMaterial color="#374151" />
      </mesh>
      <mesh position={[-25, 5, 0]} receiveShadow castShadow>
        <boxGeometry args={[1, 10, 50]} />
        <meshStandardMaterial color="#374151" />
      </mesh>
      <mesh position={[25, 5, 0]} receiveShadow castShadow>
        <boxGeometry args={[1, 10, 50]} />
        <meshStandardMaterial color="#374151" />
      </mesh>

      {OBSTACLES.map((obs, i) => (
        <mesh 
          key={i} 
          position={[obs.x, 2, obs.z]} 
          castShadow 
          receiveShadow
        >
          <boxGeometry args={[obs.size, 4, obs.size]} />
          <meshStandardMaterial color="#8b5a2b" />
        </mesh>
      ))}
    </group>
  );
}

export default function Game() {
  const players = useGameStore(state => state.players);
  const myId = useGameStore(state => state.myId);

  return (
    <div className="absolute inset-0 bg-sky-200">
      <Canvas shadows camera={{ fov: 75 }}>
        <Sky sunPosition={[100, 20, 100]} />
        <ambientLight intensity={0.4} />
        <directionalLight 
          castShadow 
          position={[50, 50, 50]} 
          intensity={1.5} 
          shadow-mapSize={[2048, 2048]}
        >
          <orthographicCamera attach="shadow-camera" args={[-50, 50, 50, -50]} />
        </directionalLight>

        <Map />
        <Coins />
        
        {Object.values(players).map((p: any) => {
          return <OtherPlayer key={p.id} player={p} isLocal={p.id === myId} myId={myId} />;
        })}

        <PlayerController />
      </Canvas>
      
      <div className="absolute top-1/2 left-1/2 w-1 h-1 bg-white rounded-full -translate-x-1/2 -translate-y-1/2 pointer-events-none mix-blend-difference" />
    </div>
  );
}
