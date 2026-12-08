
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/OrbitControls.js";

const sceneElement = document.getElementById("scene");

// Scene
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bc7dc);
scene.fog = new THREE.Fog(0x9bc7dc, 100, 250);

// Camera
const camera = new THREE.PerspectiveCamera(
    65,
    sceneElement.clientWidth / sceneElement.clientHeight,
    0.1,
    500
);

camera.position.set(65, 48, 75);

// Renderer
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(sceneElement.clientWidth, sceneElement.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
sceneElement.appendChild(renderer.domElement);

// Mouse controls
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2.05;
controls.minDistance = 12;
controls.maxDistance = 150;

// Lighting
scene.add(new THREE.HemisphereLight(0xffffff, 0x52634b, 2));

const sunlight = new THREE.DirectionalLight(0xffffff, 2.5);
sunlight.position.set(40, 80, 30);
sunlight.castShadow = true;
scene.add(sunlight);

// Materials
const grassMaterial = new THREE.MeshStandardMaterial({
    color: 0x54834b
});

const roadMaterial = new THREE.MeshStandardMaterial({
    color: 0x45494b
});

const buildingMaterial = new THREE.MeshStandardMaterial({
    color: 0xd5d0c3
});

const maroonMaterial = new THREE.MeshStandardMaterial({
    color: 0x781e35
});

const windowMaterial = new THREE.MeshStandardMaterial({
    color: 0x75b8d0,
    metalness: 0.25,
    roughness: 0.25
});

// Ground
function addBox(name, x, y, z, width, height, depth, material) {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    const mesh = new THREE.Mesh(geometry, material);

    mesh.position.set(x, y + height / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = name;

    scene.add(mesh);
    return mesh;
}

addBox("Campus Ground", 0, -1, 0, 180, 1, 180, grassMaterial);

// Main roads
addBox("Main Road", 0, 0.01, 0, 9, 0.12, 115, roadMaterial);
addBox("Cross Road", 0, 0.02, 5, 105, 0.13, 8, roadMaterial);

// Building creator
function createBuilding(name, x, z, floors, width, depth, color = buildingMaterial) {
    const height = floors * 4;

    addBox(name, x, 0.15, z, width, height, depth, color);

    // Roof
    addBox(name + " Roof", x, height + 0.15, z, width + 1, 0.5, depth + 1, maroonMaterial);

    // Windows
    for (let floor = 0; floor < floors; floor++) {
        for (let i = 0; i < Math.floor(width / 3); i++) {
            const wx = x - width / 2 + 2 + i * 3;

            addBox(
                name + " Window",
                wx,
                0.9 + floor * 4,
                z - depth / 2 - 0.07,
                1.2,
                1.5,
                0.12,
                windowMaterial
            );
        }
    }

    // Entrance
    addBox(
        name + " Entrance",
        x,
        0.15,
        z - depth / 2 - 0.15,
        3,
        2.7,
        0.3,
        maroonMaterial
    );

    // Sign
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#17251e";
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 42px Arial";
    ctx.textAlign = "center";
    ctx.fillText(name, 256, 78);

    const texture = new THREE.CanvasTexture(canvas);
    const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(12, 3),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true })
    );

    sign.position.set(x, height + 4, z - depth / 2 - 0.3);
    scene.add(sign);
}

// Main campus buildings
createBuilding("Green Building", -28, -12, 4, 15, 18);
createBuilding("A-Block", 23, -12, 4, 17, 20);
createBuilding("B-Block", -25, 32, 3, 20, 24);
createBuilding("C-Block", 27, 35, 7, 30, 24);

// College shop
createBuilding("College Shop", -43, 5, 1, 10, 9, maroonMaterial);

// Canteen
createBuilding("Canteen", 47, 12, 1, 15, 12);

// Trees
const treeTrunk = new THREE.MeshStandardMaterial({ color: 0x68452c });
const treeLeaves = new THREE.MeshStandardMaterial({ color: 0x226b38 });

function addTree(x, z) {
    addBox("Tree Trunk", x, 0, z, 0.8, 3, 0.8, treeTrunk);

    const leaves = new THREE.Mesh(
        new THREE.SphereGeometry(2.4, 12, 10),
        treeLeaves
    );

    leaves.position.set(x, 4.2, z);
    leaves.castShadow = true;
    scene.add(leaves);
}

for (let i = 0; i < 45; i++) {
    const x = (Math.random() - 0.5) * 150;
    const z = (Math.random() - 0.5) * 150;
    addTree(x, z);
}

// Control instructions
const help = document.createElement("div");
help.id = "controls";
help.innerHTML = `
    <b>EXPLORATION CONTROLS</b><br>
    Mouse drag – Look around<br>
    Scroll – Zoom in / out<br>
    W / A / S / D – Move camera<br>
    Right-click drag – Pan campus
`;

sceneElement.appendChild(help);

// Keyboard movement
const keys = {};

window.addEventListener("keydown", (event) => {
    keys[event.key.toLowerCase()] = true;
});

window.addEventListener("keyup", (event) => {
    keys[event.key.toLowerCase()] = false;
});

function moveCamera() {
    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    direction.y = 0;
    direction.normalize();

    const right = new THREE.Vector3();
    right.crossVectors(direction, camera.up).normalize();

    const speed = 0.6;

    if (keys["w"]) camera.position.addScaledVector(direction, speed);
    if (keys["s"]) camera.position.addScaledVector(direction, -speed);
    if (keys["a"]) camera.position.addScaledVector(right, speed);
    if (keys["d"]) camera.position.addScaledVector(right, -speed);

    if (keys["w"] || keys["s"] || keys["a"] || keys["d"]) {
        controls.target.copy(camera.position).add(direction);
    }
}

// Responsive screen
window.addEventListener("resize", () => {
    const width = sceneElement.clientWidth;
    const height = sceneElement.clientHeight;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
});

// Animation
function animate() {
    requestAnimationFrame(animate);

    moveCamera();
    controls.update();
    renderer.render(scene, camera);
}

animate();
