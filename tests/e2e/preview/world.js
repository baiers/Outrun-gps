// Dev preview of the 3D world: renders the bundled demo world from a car
// position on the demo route. Used by tests/e2e (world screenshots) and for
// tuning the look. Query: ?along=metres&theme=sunset&cam=medium
import { CAMERA, THEMES } from '../../../js/config.js';
import { prepareRoute } from '../../../js/routing.js';
import { WorldGL } from '../../../js/world/gl.js';
import { buildTileMesh, makeProjection } from '../../../js/world/mesh.js';
import { RoutePath, buildRouteMesh } from '../../../js/world/route.js';
import { CarPose, chaseCamera } from '../../../js/world/pose.js';
import { SkyRenderer } from '../../../js/sky.js';
import { CarSprite } from '../../../js/carsprite.js';

const q = new URLSearchParams(location.search);
const along = Number(q.get('along') || 300);
const themeName = q.get('theme') || 'sunset';
const preset = CAMERA.presets[q.get('cam') || 'medium'];
const sceneH = Number(q.get('h') || 270);

const route = prepareRoute(await (await fetch('../../../assets/demo-route.json')).json());
const world = await (await fetch('../../../assets/demo-world.json')).json();
const p0 = route.pts[0];
const proj = makeProjection(p0.lat, p0.lon);

const scene = document.getElementById('scene');
const skyCanvas = document.getElementById('sky');
const H = sceneH;
const W = Math.round((H * innerWidth) / innerHeight);
scene.width = W;
scene.height = H;
const gl = new WorldGL(scene);
const sky = new SkyRenderer(skyCanvas);
sky.resize(W, H);
const theme = THEMES[themeName];
gl.setTheme(theme.world);
sky.setTheme(themeName, theme);

const path = new RoutePath(route, proj);
const t0 = performance.now();
for (const [key, data] of Object.entries(world.tiles)) {
  const [ty, tx] = key.split(':').map(Number);
  const mesh = buildTileMesh(data, ty, tx, proj);
  gl.addTile(mesh);
  path.matchLanes(mesh.lanes);
}
const meshMs = performance.now() - t0;
gl.setRoute(buildRouteMesh(path));

const pose = new CarPose();
pose.onRoute(path, along, 0.016);
const cam = chaseCamera(pose, preset);
gl.setCamera(cam, preset.fov);
gl.draw();
sky.draw(gl.horizonY(), pose.heading, 0);

// Car sprite: as wide as a 405 at its distance from the camera.
const left = gl.project(pose.x - Math.cos((pose.heading * Math.PI) / 180) * 0.86, pose.y + Math.sin((pose.heading * Math.PI) / 180) * 0.86, 0);
const right = gl.project(pose.x + Math.cos((pose.heading * Math.PI) / 180) * 0.86, pose.y - Math.sin((pose.heading * Math.PI) / 180) * 0.86, 0);
const pxPerScene = innerHeight / H;
const sprite = new CarSprite('../../../assets/car/peugeot405');
await sprite.load();
const carW = Math.abs(right.x - left.x) * pxPerScene;
const scale = Math.max(1, Math.round((carW * devicePixelRatio) / sprite.bodyWidth));
const car = document.getElementById('car');
car.width = sprite.frameWidth * scale;
car.height = sprite.frameHeight * scale;
car.style.width = `${(sprite.frameWidth * scale) / devicePixelRatio}px`;
car.style.height = `${(sprite.frameHeight * scale) / devicePixelRatio}px`;
car.style.transform = 'translateX(-50%)';
const bottom = ((left.y + right.y) / 2) * pxPerScene;
car.style.top = `${bottom - (sprite.groundRow * scale) / devicePixelRatio}px`;
sprite.draw(car.getContext('2d'), 0, 0, scale, false, { turn: Number(q.get('turn') || 0) });

window.__preview = { ready: true, meshMs, matched: path.matched, segments: path.xs.length - 1, offset: pose.offset, heading: pose.heading, carScale: scale, horizon: gl.horizonY() };
