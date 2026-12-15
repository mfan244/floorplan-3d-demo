import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
export function viewer(el: HTMLElement) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  el.append(renderer.domElement);
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 800);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minZoom = 0.18;
  controls.maxZoom = 16;
  const sun = new T.DirectionalLight(0xfff6ea, 2.15);
  sun.position.set(-4, 9, 5);
  scene.add(sun, new T.HemisphereLight(0xffffff, 0xc6cbd7, 1.85));
  let model: T.Group | undefined,
    size = new T.Vector3(10, 3, 8),
    top = false;
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener("change", draw);
  function resize() {
    const w = el.clientWidth,
      h = el.clientHeight;
    if (!w || !h) return;
    const span = top
      ? Math.max(size.z, (size.x * h) / w) * 1.23
      : Math.max(
          ((size.x + size.z) * 0.72 * h) / w,
          (size.x + size.z) * 0.46 + size.y * 0.79,
        ) * 1.17;
    camera.top = span / 2;
    camera.bottom = -camera.top;
    camera.right = (camera.top * w) / h;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    draw();
  }
  const obs = new ResizeObserver(resize);
  obs.observe(el);
  function view(overhead = false) {
    top = overhead;
    camera.zoom = 1;
    controls.target.set(0, 0, 0);
    camera.position.copy(
      top ? new T.Vector3(0, 200, 0.001) : new T.Vector3(105, 128, 135),
    );
    controls.update();
    resize();
  }
  function clear() {
    model?.traverse((m) => {
      if (m instanceof T.Mesh || m instanceof T.LineSegments) {
        m.geometry.dispose();
        m.material.dispose();
      }
    });
    if (model) scene.remove(model);
    model = undefined;
    draw();
  }
  return {
    view,
    clear,
    async show(data: ArrayBuffer) {
      const group = (await new GLTFLoader().parseAsync(data, "")).scene;
      clear();
      model = group;
      const bounds = new T.Box3().setFromObject(group);
      bounds.getSize(size);
      group.position.sub(bounds.getCenter(new T.Vector3()));
      const ink = new T.LineBasicMaterial({
        color: 0x354039,
        transparent: true,
        opacity: 0.24,
      });
      group.traverse((m) => {
        if (m instanceof T.Mesh) {
          m.add(new T.LineSegments(new T.EdgesGeometry(m.geometry), ink));
          if (m.name.startsWith("Oak")) {
            const seams = [];
            for (let z = bounds.min.z + 0.24; z < bounds.max.z; z += 0.24)
              seams.push(bounds.min.x, 0.003, z, bounds.max.x, 0.003, z);
            const geo = new T.BufferGeometry();
            geo.setAttribute(
              "position",
              new T.Float32BufferAttribute(seams, 3),
            );
            group.add(
              new T.LineSegments(
                geo,
                new T.LineBasicMaterial({
                  color: 0x885326,
                  opacity: 0.24,
                  transparent: true,
                }),
              ),
            );
          }
        }
      });
      scene.add(group);
      view();
    },
    dispose() {
      obs.disconnect();
      clear();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
