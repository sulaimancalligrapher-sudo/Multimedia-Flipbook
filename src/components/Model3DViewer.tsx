import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RotateCcw, RotateCw } from 'lucide-react';

export interface Model3DViewerHandle {
  resetView: () => void;
  toggleAutoRotate: () => void;
}

export interface Model3DLoadingState {
  loading: boolean;
  progress: number | null; // 0..100 or null when indeterminate
  error: string | null;
}

interface Model3DViewerProps {
  src: string;
  title?: string;
  transparent?: boolean;
  frameless?: boolean;
  hideInternalToolbar?: boolean;
  autoRotate?: boolean;
  onAutoRotateChange?: (value: boolean) => void;
  onLoadingStateChange?: (state: Model3DLoadingState) => void;
  abortSignal?: AbortSignal;
}

// Keep up to 6 downloaded GLB/GLTF buffers in memory so reopening is instant
const MODEL_BUFFER_CACHE = new Map<string, ArrayBuffer>();
const MAX_CACHE_ENTRIES = 6;

function setCachedBuffer(key: string, buffer: ArrayBuffer) {
  if (MODEL_BUFFER_CACHE.size >= MAX_CACHE_ENTRIES) {
    const firstKey = MODEL_BUFFER_CACHE.keys().next().value;
    if (firstKey) MODEL_BUFFER_CACHE.delete(firstKey);
  }
  MODEL_BUFFER_CACHE.set(key, buffer);
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

const Model3DViewer = forwardRef<Model3DViewerHandle, Model3DViewerProps>(
  (
    {
      src,
      title,
      transparent = false,
      frameless = false,
      hideInternalToolbar = false,
      autoRotate: controlledAutoRotate,
      onAutoRotateChange,
      onLoadingStateChange,
      abortSignal,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const resetViewRef = useRef<(() => void) | null>(null);
    const requestRenderRef = useRef<(() => void) | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const autoRotateRef = useRef<boolean>(false);
    const onLoadingStateChangeRef = useRef(onLoadingStateChange);

    const [internalAutoRotate, setInternalAutoRotate] = useState(false);
    const [loading, setLoading] = useState(true);
    const [progress, setProgress] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    const effectiveAutoRotate =
      controlledAutoRotate !== undefined ? controlledAutoRotate : internalAutoRotate;

    useEffect(() => {
      onLoadingStateChangeRef.current = onLoadingStateChange;
    }, [onLoadingStateChange]);

    useEffect(() => {
      autoRotateRef.current = effectiveAutoRotate;
      requestRenderRef.current?.();
    }, [effectiveAutoRotate]);

    // Update transparent / solid background dynamically without reloading the 3D model
    useEffect(() => {
      const scene = sceneRef.current;
      const renderer = rendererRef.current;
      if (!scene || !renderer) return;
      if (transparent) {
        scene.background = null;
        renderer.setClearColor(0x000000, 0);
      } else {
        scene.background = new THREE.Color(0xf1f5f9);
        renderer.setClearColor(0xf1f5f9, 1);
      }
      requestRenderRef.current?.();
    }, [transparent]);

    const toggleAutoRotate = () => {
      const next = !effectiveAutoRotate;
      if (controlledAutoRotate === undefined) setInternalAutoRotate(next);
      onAutoRotateChange?.(next);
    };

    useImperativeHandle(ref, () => ({
      resetView: () => resetViewRef.current?.(),
      toggleAutoRotate,
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      let disposed = false;
      let frameId = 0;
      const isSoftwareGl = detectSoftwareWebGL();
      const localAbort = new AbortController();

      const onExternalAbort = () => localAbort.abort();
      abortSignal?.addEventListener('abort', onExternalAbort);

      const notify = (next: Model3DLoadingState) => {
        if (disposed) return;
        setLoading(next.loading);
        setProgress(next.progress);
        setError(next.error);
        onLoadingStateChangeRef.current?.(next);
      };

      const width = Math.max(260, container.clientWidth);
      const height = Math.max(260, container.clientHeight);

      const scene = new THREE.Scene();
      scene.background = transparent ? null : new THREE.Color(0xf1f5f9);
      sceneRef.current = scene;

      const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 100);
      camera.position.set(1.8, 1.35, 2.2);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: true,
      });
      rendererRef.current = renderer;
      renderer.setClearColor(transparent ? 0x000000 : 0xf1f5f9, transparent ? 0 : 1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // Studio environment reflection for realistic PBR metals & materials
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      roomEnv.dispose();
      pmremGenerator.dispose();

      // Warm/cool balanced 3-point lighting
      const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0xcbd5e1, 1.0);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.85);
      keyLight.position.set(3.5, 5, 4);
      keyLight.castShadow = !isSoftwareGl;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.8);
      rimLight.position.set(-4, 2.5, -3);
      scene.add(rimLight);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.minDistance = 0.6;
      controls.maxDistance = 8;
      controls.target.set(0, 0, 0);

      let mixer: THREE.AnimationMixer | null = null;
      let loadedModel: THREE.Object3D | null = null;
      const clock = new THREE.Clock();

      let renderBusy = false;
      let renderDirty = false;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const requestRender = () => {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;
          const delta = clock.getDelta();
          if (mixer) mixer.update(delta);
          if (autoRotateRef.current && !isSoftwareGl) {
            controls.autoRotate = true;
            controls.autoRotateSpeed = 2.0;
          } else {
            controls.autoRotate = false;
          }
          controls.update();
          renderer.render(scene, camera);

          const done = () => {
            renderBusy = false;
            if (!disposed && (renderDirty || mixer || (autoRotateRef.current && !isSoftwareGl))) {
              requestRender();
            }
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      };
      requestRenderRef.current = requestRender;

      controls.addEventListener('change', requestRender);

      const resetCameraView = () => {
        camera.position.set(1.8, 1.35, 2.2);
        controls.target.set(0, 0, 0);
        controls.update();
        requestRender();
      };
      resetViewRef.current = resetCameraView;

      const dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
      const gltfLoader = new GLTFLoader();
      gltfLoader.setDRACOLoader(dracoLoader);

      const mountParsedGltf = (buffer: ArrayBuffer) => {
        if (disposed) return;
        // Clone buffer so GLTFLoader can safely transfer/parse without detaching cache
        const copy = buffer.slice(0);
        gltfLoader.parse(
          copy,
          '',
          (gltf) => {
            if (disposed) return;
            const model = gltf.scene;
            loadedModel = model;

            const box = new THREE.Box3().setFromObject(model);
            const center = box.getCenter(new THREE.Vector3());
            const size = box.getSize(new THREE.Vector3());
            const maxDim = Math.max(size.x, size.y, size.z) || 1;
            const scale = 1.65 / maxDim;

            model.scale.setScalar(scale);
            model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);

            model.traverse((child) => {
              if ((child as THREE.Mesh).isMesh) {
                const mesh = child as THREE.Mesh;
                mesh.castShadow = !isSoftwareGl;
                mesh.receiveShadow = !isSoftwareGl;
              }
            });

            scene.add(model);

            if (gltf.animations && gltf.animations.length > 0) {
              mixer = new THREE.AnimationMixer(model);
              gltf.animations.forEach((clip) => {
                mixer?.clipAction(clip).play();
              });
            }

            if (!isSoftwareGl) {
              try {
                renderer.compile(scene, camera);
              } catch {
                // ignore shader prewarm warning
              }
            }

            notify({ loading: false, progress: 100, error: null });
            requestRender();
          },
          () => {
            if (disposed) return;
            notify({
              loading: false,
              progress: null,
              error: 'تعذر قراءة المجسم ثلاثي الأبعاد. تأكد أن الملف بصيغة GLB/GLTF سليمة.',
            });
          }
        );
      };

      const fetchAndLoad = async () => {
        const cached = MODEL_BUFFER_CACHE.get(src);
        if (cached) {
          notify({ loading: true, progress: 95, error: null });
          mountParsedGltf(cached);
          return;
        }

        notify({ loading: true, progress: 0, error: null });
        try {
          const resp = await fetch(src, { signal: localAbort.signal });
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          const totalHeader = Number(resp.headers.get('content-length') || 0);
          let buffer: ArrayBuffer;

          if (resp.body && totalHeader > 0) {
            const reader = resp.body.getReader();
            const chunks: Uint8Array[] = [];
            let received = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                chunks.push(value);
                received += value.byteLength;
                const pct = Math.min(96, Math.round((received / totalHeader) * 100));
                notify({ loading: true, progress: pct, error: null });
              }
            }
            const merged = new Uint8Array(received);
            let offset = 0;
            for (const chunk of chunks) {
              merged.set(chunk, offset);
              offset += chunk.byteLength;
            }
            buffer = merged.buffer;
          } else {
            notify({ loading: true, progress: null, error: null });
            buffer = await resp.arrayBuffer();
          }

          if (disposed) return;
          setCachedBuffer(src, buffer);
          notify({ loading: true, progress: 98, error: null });
          mountParsedGltf(buffer);
        } catch (err) {
          if (disposed) return;
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          notify({
            loading: false,
            progress: null,
            error: 'تعذر تحميل النموذج ثلاثي الأبعاد. تأكد أن الملف بصيغة GLB/GLTF ومشارك للعامة.',
          });
        }
      };

      void fetchAndLoad();

      const onResize = () => {
        if (!container || disposed) return;
        const w = Math.max(260, container.clientWidth);
        const h = Math.max(260, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      };

      const resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(container);

      requestRender();

      return () => {
        disposed = true;
        localAbort.abort();
        abortSignal?.removeEventListener('abort', onExternalAbort);
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        controls.removeEventListener('change', requestRender);
        controls.dispose();
        dracoLoader.dispose();
        envTarget.dispose();
        sceneRef.current = null;
        rendererRef.current = null;
        requestRenderRef.current = null;

        if (loadedModel) {
          loadedModel.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.geometry?.dispose();
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              mats.forEach((mat) => {
                if (!mat) return;
                Object.values(mat).forEach((val) => {
                  if (val && typeof (val as THREE.Texture).dispose === 'function') {
                    (val as THREE.Texture).dispose();
                  }
                });
                mat.dispose();
              });
            }
          });
        }

        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, [src, abortSignal]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
      <div
        className={
          frameless
            ? 'relative w-full h-full overflow-hidden'
            : 'relative rounded-xl border border-slate-200 bg-slate-100 overflow-hidden'
        }
      >
        <div
          ref={mountRef}
          aria-label={title || 'عارض ثلاثي الأبعاد'}
          className={
            frameless
              ? 'w-full h-full touch-none cursor-grab active:cursor-grabbing'
              : 'w-full h-[300px] sm:h-[360px] touch-none cursor-grab active:cursor-grabbing'
          }
        />

        {loading && !hideInternalToolbar && (
          <div className="absolute inset-0 bg-slate-100/90 flex flex-col items-center justify-center gap-2 text-slate-600">
            <div className="w-7 h-7 rounded-full border-2 border-slate-300 border-t-sky-600 animate-spin" />
            <span className="text-xs font-semibold">
              جارٍ تحميل المجسم ثلاثي الأبعاد{progress !== null ? ` (${progress}%)` : '...'}
            </span>
          </div>
        )}

        {error && !hideInternalToolbar && (
          <div className="absolute inset-0 bg-slate-50 flex items-center justify-center p-5 text-center text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        {!loading && !error && !hideInternalToolbar && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-white border-t border-slate-200 text-xs text-slate-600">
            <span>اسحب للتدوير · قرّب بالإصبعين أو العجلة</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleAutoRotate}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  effectiveAutoRotate
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <RotateCw className="w-3 h-3" />
                <span>دوران تلقائي</span>
              </button>
              <button
                type="button"
                onClick={() => resetViewRef.current?.()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>إعادة الضبط</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);

Model3DViewer.displayName = 'Model3DViewer';

export default Model3DViewer;
