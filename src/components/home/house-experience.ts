import * as THREE from "three";
import { createHouseWorld } from "./house-world";
import { courses } from "@/data/courses";
import { safeStart, walk } from "./house-navigation";

type Room = {
  name: string;
  title: string;
  description: string;
  position: number[];
  target: number[];
  objects: string[];
};
const rooms: Record<string, Room> = {
  "main-room": {
    name: "Main room",
    title: "Make yourself at home.",
    description: "The person behind the projects. A notebook full of questions.",
    position: [0.1, 2.4, 1.5],
    target: [-4, 1.15, -1],
    objects: ["about", "principles"],
  },
  workshop: {
    name: "Workshop",
    title: "Ideas with their sleeves rolled up.",
    description: "Real systems, careful decisions, and things made useful.",
    position: [5.3, 2.5, 1.4],
    target: [4, 1.2, -3],
    objects: ["nexora", "mm2", "zikuala"],
  },
  kitchen: {
    name: "Kitchen",
    title: "A little something is cooking.",
    description: "Currently building digital examination and post-exam analysis.",
    position: [2.4, 2.5, 2.5],
    target: [5, 1.2, 0],
    objects: ["recipe"],
  },
  "reading-nook": {
    name: "Reading nook",
    title: "One problem at a time.",
    description: "Practice, persistence, and a shelf of things learned.",
    position: [-3.7, 3.1, 1],
    target: [-3.9, 1.9, -5.8],
    objects: ["practice", "credentials", ...courses.map((course) => course.id)],
  },
  garden: {
    name: "Garden",
    title: "Good things take growing.",
    description: "Some ideas have roots. Others are reaching for the light.",
    position: [-1.8, 3.1, 8.8],
    target: [-5, 0.8, 7],
    objects: ["learning"],
  },
  contact: {
    name: "Veranda",
    title: "Pull up a chair.",
    description: "There’s always room for another good conversation.",
    position: [2.5, 2.8, 9.1],
    target: [4, 1, 7],
    objects: ["contact"],
  },
};
const objectTitles: Record<string, string> = {
  about: "Hey, I’m Yonas.",
  principles: "A few things I believe.",
  nexora: "Nexora IMS",
  mm2: "MM2 Pattern Miner",
  zikuala: "Zikuala Management System",
  recipe: "Digital examination & analysis.",
  practice: "LeetCode · 420 problems solved.",
  credentials: "Seven books. Seven ways of seeing.",
  learning: "Ideas taking root.",
  contact: "Good things start here.",
};
for (const course of courses) objectTitles[course.id] = course.title;
const objectRoom = (id: string) =>
  Object.keys(rooms).find((room) => rooms[room]!.objects.includes(id));
const fallbackPoints: Record<string, number[]> = {
  about: [-4, 1.6, -1.8],
  principles: [-4, 0.9, 0.2],
  nexora: [4, 1.7, -3],
  mm2: [5.7, 1.4, -3],
  zikuala: [2.4, 1, -3],
  recipe: [5, 1.5, 0],
  practice: [-4, 2.2, -6.5],
  credentials: [-6, 1.8, -6],
  learning: [-5, 1, 7],
  contact: [4, 1, 7],
};
const vector = (array: number[]) => new THREE.Vector3(array[0], array[1], array[2]);

export async function startHouse() {
  const root = document.documentElement;
  const host = document.querySelector<HTMLElement>(".spatial-home");
  const canvas = document.querySelector<HTMLCanvasElement>("[data-house-canvas]");
  const stage = document.querySelector<HTMLElement>("[data-spatial-stage]");
  if (!host || !canvas || !stage) return;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#eee8da");
  scene.fog = new THREE.Fog("#eee8da", 45, 105);
  const camera = new THREE.PerspectiveCamera(43, 1, 0.08, 140);
  const hemisphere = new THREE.HemisphereLight("#fff3dc", "#7c876b", 2.5);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight("#ffedce", 3.7);
  sun.position.set(-12, 22, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -22;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 22;
  sun.shadow.camera.bottom = -22;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  const fill = new THREE.DirectionalLight("#dce8ed", 1.1);
  fill.position.set(15, 9, -5);
  scene.add(fill);
  const lamp = new THREE.PointLight("#ffd193", 0, 17, 2);
  lamp.position.set(0, 3, -1);
  scene.add(lamp);
  const world = createHouseWorld(() => {
    dirty = true;
  });
  scene.add(world.group);
  const points: Record<string, THREE.Vector3> = {};
  for (const [id, pos] of Object.entries(fallbackPoints)) points[id] = vector(pos);
  if ("hotspots" in world) Object.assign(points, world.hotspots);
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const eye = document.querySelector<HTMLElement>(".digital-eye");
  const dialog = document.querySelector<HTMLDialogElement>("[data-story-dialog]")!;
  const currentPosition = new THREE.Vector3(22, 18, 28),
    currentTarget = new THREE.Vector3(0, 0, 1);
  const look = new THREE.Vector2(),
    wantedLook = new THREE.Vector2();
  let currentRoom = "",
    focused = "",
    transition: {
      start: number;
      duration: number;
      from: THREE.Vector3;
      to: THREE.Vector3;
      fromTarget: THREE.Vector3;
      toTarget: THREE.Vector3;
      entry: boolean;
    } | null = null;
  let dirty = true,
    rendered = false,
    dragging = false,
    dragMoved = false,
    dragStart = { x: 0, y: 0 },
    dragLook = { x: 0, y: 0 },
    opener: HTMLElement | null = null;
  let exploring = false,
    yaw = 0,
    pitch = 0,
    viewYaw = 0,
    viewPitch = 0,
    turn = 0,
    wantsExplore = true;
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number; zoom: number } | null = null;
  let zoomTarget = 1;
  const held = new Set<string>();
  const joystick = new THREE.Vector2();
  const walkSpeed = new THREE.Vector2();
  let explorationReturn: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
  const exploreToggle = document.querySelector<HTMLButtonElement>("[data-explore-toggle]");
  const resetButton = document.querySelector<HTMLButtonElement>("[data-explore-reset]");
  const walkControls = document.querySelector<HTMLElement>("[data-walk-controls]");
  const joystickPad = document.querySelector<HTMLElement>("[data-joystick]");
  const joystickKnob = document.querySelector<HTMLElement>("[data-joystick-knob]");
  const stopInput = () => {
    held.clear();
    joystick.set(0, 0);
    walkSpeed.set(0, 0);
    turn = 0;
    dragging = false;
    touches.clear();
    pinch = null;
    if (joystickKnob) joystickKnob.style.transform = "translate(-50%, -50%)";
  };
  const reduce = () =>
    root.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const touch = matchMedia("(pointer:coarse)").matches;
  if (touch) {
    const hint = document.querySelector("[data-look-hint]");
    if (hint) hint.innerHTML = "Drag to look.<br>Tap to discover.";
  }
  const setText = (selector: string, value: string) => {
    const el = document.querySelector(selector);
    if (el) el.textContent = value;
  };
  const motionButton = document.querySelector<HTMLButtonElement>("[data-house-motion]");
  const lightButton = document.querySelector<HTMLButtonElement>("[data-house-light]");
  const syncPreferences = () => {
    const systemReduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (motionButton) {
      motionButton.disabled = systemReduced;
      motionButton.title = systemReduced ? "Your system requests reduced motion." : "";
    }
    const night = root.dataset.theme === "dark";
    root.style.colorScheme = night ? "dark" : "light";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", night ? "#182823" : "#eee8da");
    scene.background = new THREE.Color(night ? "#182823" : "#eee8da");
    scene.fog = new THREE.Fog(night ? "#182823" : "#eee8da", 45, 105);
    hemisphere.intensity = night ? 1.2 : 2.5;
    sun.intensity = night ? 0.45 : 3.7;
    fill.intensity = night ? 0.4 : 1.1;
    lamp.intensity = night ? 22 : 0;
    world.eveningLights.forEach((light) => {
      light.intensity = night ? Number(light.userData.eveningIntensity) : 0;
    });
    sun.color.set(night ? "#a8beed" : "#ffedce");
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMappingExposure = night ? 1.15 : 1.2;
    lightButton?.setAttribute("aria-pressed", String(night));
    lightButton?.setAttribute("aria-label", night ? "Switch to daylight" : "Switch to evening");
    setText("[data-light-label]", night ? "Evening" : "Daylight");
    motionButton?.setAttribute("aria-pressed", String(reduce()));
    motionButton?.setAttribute(
      "aria-label",
      reduce() ? "Enable camera motion" : "Pause camera motion",
    );
    setText(
      "[data-motion-label]",
      systemReduced ? "Reduced motion" : reduce() ? "Motion off" : "Motion on",
    );
    if (exploreToggle) {
      exploreToggle.disabled = reduce();
      exploreToggle.title = reduce()
        ? "Camera motion is paused. Use the room shortcuts to explore."
        : "Walk with WASD or the touch joystick. Drag to look.";
    }
    if (reduce() && exploring) setExploring(false);
    if (!reduce() && wantsExplore && currentRoom && !exploring) setExploring(true, false);
    if (reduce()) {
      wantedLook.set(0, 0);
      look.set(0, 0);
      if (transition) {
        currentPosition.copy(transition.to);
        currentTarget.copy(transition.toTarget);
        transition = null;
        world.roof.visible = !currentRoom;
      }
    }
    dirty = true;
  };
  const persist = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {}
  };
  motionButton?.addEventListener("click", () => {
    root.dataset.motion = root.dataset.motion === "off" ? "on" : "off";
    persist("home-motion", root.dataset.motion);
    syncPreferences();
  });
  lightButton?.addEventListener("click", () => {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    persist("home-evening-v2", String(root.dataset.theme === "dark"));
    syncPreferences();
  });
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", syncPreferences);
  syncPreferences();
  function resize() {
    const rect = stage!.getBoundingClientRect();
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.fov = currentRoom
      ? rect.width < 700
        ? 62
        : currentRoom === "reading-nook"
          ? 65
          : 55
      : 43;
    if (focused && innerWidth > 800)
      camera.setViewOffset(rect.width, rect.height, rect.width * 0.19, 0, rect.width, rect.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    dirty = true;
  }
  new ResizeObserver(resize).observe(stage);
  resize();
  function moveTo(position: THREE.Vector3, target: THREE.Vector3, entry = false) {
    wantedLook.set(0, 0);
    look.set(0, 0);
    if (reduce()) {
      currentPosition.copy(position);
      currentTarget.copy(target);
      transition = null;
      world.roof.visible = !currentRoom;
    } else
      transition = {
        start: performance.now(),
        duration: entry ? 1900 : focused ? 650 : 950,
        from: currentPosition.clone(),
        to: position,
        fromTarget: currentTarget.clone(),
        toTarget: target,
        entry,
      };
    dirty = true;
  }
  function navigate(id: string, push = true) {
    if (id && !rooms[id]) return;
    setExploring(false, false);
    delete host!.dataset.focused;
    if (dialog.open) {
      focused = "";
      dialog.close();
    }
    const entry = !currentRoom && !!id;
    currentRoom = id;
    zoomTarget = 1;
    focused = "";
    host!.dataset.houseState = id ? "inside" : "outside";
    host!.dataset.room = id || "outside";
    world.roof.visible = entry && !reduce() ? true : !id;
    renderer.shadowMap.needsUpdate = true;
    if (push) {
      const hash = id ? `#${id}` : location.pathname;
      history.pushState({ room: id }, "", hash);
    }
    document
      .querySelectorAll<HTMLElement>("[data-room-object]")
      .forEach((el) => (el.hidden = el.dataset.roomObject !== id));
    document.querySelectorAll<HTMLAnchorElement>("[data-go-room]").forEach((a) => {
      if (a.dataset.goRoom === id) {
        a.setAttribute("aria-current", "location");
        const nav = a.parentElement;
        if (nav && nav.scrollWidth > nav.clientWidth)
          nav.scrollTo({
            left: a.offsetLeft - nav.offsetLeft - nav.clientWidth / 2 + a.clientWidth / 2,
            behavior: reduce() ? "instant" : "smooth",
          });
      } else a.removeAttribute("aria-current");
    });
    const room = rooms[id];
    setText("[data-current-room]", room ? `Inside / ${room.name}` : "At the garden gate");
    if (room) {
      setText("[data-room-title]", room.title);
      setText("[data-room-description]", room.description);
      setText(
        "[data-room-number]",
        `${String(Object.keys(rooms).indexOf(id) + 1).padStart(2, "0")} / ${room.name.toUpperCase()}`,
      );
      setText("[data-spatial-announcement]", `${room.name}. ${room.description}`);
      const position = vector(room.position);
      const target = vector(room.target);
      if (wantsExplore && !reduce()) {
        const safe = safeStart(position, world.collisions);
        target.x += safe.x - position.x;
        target.z += safe.z - position.z;
        position.set(safe.x, position.y, safe.z);
      }
      moveTo(position, target, entry);
    } else moveTo(new THREE.Vector3(22, 18, 28), new THREE.Vector3(0, 0, 1));
    if (id && wantsExplore) setExploring(true, false);
    document.querySelector<HTMLDetailsElement>(".spatial-object-list")?.removeAttribute("open");
    if (push) {
      if (exploring) canvas!.focus({ preventScroll: true });
      else if (id)
        document.querySelector<HTMLElement>("[data-room-title]")?.focus({ preventScroll: true });
      else
        document.querySelector<HTMLElement>("[data-enter-house]")?.focus({ preventScroll: true });
    }
    resize();
  }
  function inspect(id: string, source?: HTMLElement) {
    const roomId = objectRoom(id);
    if (!currentRoom || !roomId || (!exploring && roomId !== currentRoom)) return;
    if (!dialog.open) {
      opener = source || document.querySelector<HTMLElement>(`[data-hotspot="${id}"]`);
      if (exploring)
        explorationReturn = { position: currentPosition.clone(), target: currentTarget.clone() };
    }
    stopInput();
    focused = id;
    document
      .querySelectorAll<HTMLElement>("[data-story]")
      .forEach((el) => (el.hidden = el.dataset.story !== id));
    setText("[data-story-title]", objectTitles[id] || "Look a little closer.");
    setText("[data-story-location]", rooms[roomId]!.name.toUpperCase());
    const point = points[id];
    if (point) {
      const direction = currentPosition.clone().sub(point).normalize();
      const pos = point.clone().add(direction.multiplyScalar(innerWidth < 700 ? 4 : 3.4));
      pos.y = Math.max(1.7, pos.y);
      moveTo(pos, point);
    }
    if (!dialog.open) dialog.showModal();
    document.querySelector<HTMLElement>("[data-story-title]")?.focus({ preventScroll: true });
    dialog.scrollTop = 0;
    resize();
    host!.dataset.focused = id;
    host!.dataset.eye = "hidden";
  }
  dialog.addEventListener("close", () => {
    const wasFocused = !!focused;
    focused = "";
    delete host!.dataset.focused;
    if (wasFocused && rooms[currentRoom]) {
      if (exploring && explorationReturn) {
        moveTo(explorationReturn.position, explorationReturn.target);
        explorationReturn = null;
      } else moveTo(vector(rooms[currentRoom]!.position), vector(rooms[currentRoom]!.target));
      opener?.focus({ preventScroll: true });
    }
    resize();
  });
  document.querySelector("[data-story-close]")?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        dialog.close();
    }
  });
  document
    .querySelectorAll<HTMLElement>("[data-inspect]")
    .forEach((el) => el.addEventListener("click", () => inspect(el.dataset.inspect!, el)));
  document.querySelector("[data-enter-house]")?.addEventListener("click", (e) => {
    if (root.dataset.world !== "ready") return;
    e.preventDefault();
    navigate("main-room");
  });
  document.querySelector("[data-open-practice]")?.addEventListener("click", (event) => {
    if (root.dataset.world !== "ready") return;
    event.preventDefault();
    navigate("reading-nook");
    currentPosition.copy(vector(rooms["reading-nook"]!.position));
    currentTarget.copy(vector(rooms["reading-nook"]!.target));
    transition = null;
    world.roof.visible = false;
    inspect("practice", event.currentTarget as HTMLElement);
  });
  document.querySelector("[data-return-outside]")?.addEventListener("click", () => navigate(""));
  document.querySelectorAll<HTMLAnchorElement>("[data-go-room]").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      navigate(a.dataset.goRoom!);
    }),
  );
  const readRoomHash = () => {
    try {
      return decodeURIComponent(location.hash.slice(1));
    } catch {
      return "";
    }
  };
  window.addEventListener("popstate", () => navigate(readRoomHash(), false));
  const emailLink = document.querySelector<HTMLAnchorElement>(".story-email");
  document.querySelector("[data-spatial-copy]")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(emailLink?.textContent || "");
      setText("[data-copy-result]", "Email copied. See you in the inbox!");
    } catch {
      setText("[data-copy-result]", "Select and copy the email address above.");
    }
  });
  function pickedObject(event: PointerEvent | MouseEvent) {
    const rect = canvas!.getBoundingClientRect();
    mouse.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      (-(event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(mouse, camera);
    const intersections = raycaster.intersectObjects(
      world.group.children.filter((child) => child.visible),
      true,
    );
    for (const hit of intersections.slice(0, 1)) {
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        if (
          typeof obj.userData.inspect === "string" &&
          (exploring
            ? !!objectRoom(obj.userData.inspect)
            : rooms[currentRoom]?.objects.includes(obj.userData.inspect))
        )
          return obj.userData.inspect as string;
        obj = obj.parent;
      }
    }
    return "";
  }
  function pinchDistance() {
    const [a, b] = touches.values();
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  function beginDrag(event: Pick<PointerEvent, "clientX" | "clientY">) {
    dragging = true;
    dragStart = { x: event.clientX, y: event.clientY };
    dragLook = exploring ? { x: yaw, y: pitch } : { x: wantedLook.x, y: wantedLook.y };
  }
  canvas.addEventListener("pointermove", (event) => {
    if (!currentRoom || focused) return;
    if (event.pointerType === "touch" && !touches.has(event.pointerId)) return;
    if (touches.has(event.pointerId)) {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinch) {
        zoomTarget = THREE.MathUtils.clamp(
          (pinchDistance() / pinch.distance) * pinch.zoom,
          0.75,
          1.8,
        );
        dirty = true;
        return;
      }
    }
    const rect = canvas.getBoundingClientRect();
    if (eye) {
      eye.style.left = `${event.clientX}px`;
      eye.style.top = `${event.clientY}px`;
    }
    host.dataset.eye = touch ? "hidden" : pickedObject(event) ? "focus" : "look";
    if (reduce()) return;
    if (exploring) {
      if (!dragging) return;
      const dx = event.clientX - dragStart.x,
        dy = event.clientY - dragStart.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) dragMoved = true;
      yaw = dragLook.x - dx * 0.006;
      pitch = THREE.MathUtils.clamp(dragLook.y + dy * 0.004, -0.65, 0.65);
    } else if (event.pointerType === "touch") {
      if (!dragging) return;
      const dx = (event.clientX - dragStart.x) / rect.width,
        dy = (event.clientY - dragStart.y) / rect.height;
      if (Math.abs(dx) + Math.abs(dy) > 0.025) dragMoved = true;
      wantedLook.set(
        THREE.MathUtils.clamp(dragLook.x - dx * 2, -2, 2),
        THREE.MathUtils.clamp(dragLook.y + dy * 1.5, -0.6, 0.6),
      );
    } else
      wantedLook.set(
        (event.clientX / innerWidth - 0.5) * 1.5,
        (0.5 - event.clientY / innerHeight) * 0.7,
      );
    dirty = true;
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (!currentRoom || focused || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (event.pointerType === "touch") {
      if (touches.size >= 2) return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
      if (touches.size === 2) {
        dragging = false;
        dragMoved = true;
        pinch = { distance: Math.max(1, pinchDistance()), zoom: zoomTarget };
        return;
      }
    } else if (exploring) canvas.setPointerCapture(event.pointerId);
    dragMoved = false;
    beginDrag(event);
    if (exploring) canvas.focus({ preventScroll: true });
  });
  function endPointer(event: PointerEvent) {
    if (event.pointerType === "touch" && !touches.delete(event.pointerId)) return;
    dragging = false;
    if (pinch) {
      pinch = null;
      const remaining = touches.values().next().value;
      if (remaining) beginDrag({ clientX: remaining.x, clientY: remaining.y });
    }
  }
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("lostpointercapture", endPointer);
  canvas.addEventListener("pointerleave", () => {
    host.dataset.eye = "hidden";
    if (!touch && !exploring) {
      wantedLook.set(0, 0);
      dirty = true;
    }
  });
  canvas.addEventListener("click", (event) => {
    if (dragMoved || pinch) return;
    const id = pickedObject(event);
    if (id) inspect(id, canvas);
  });
  canvas.addEventListener("keydown", (event) => {
    if (!currentRoom || reduce() || exploring) return;
    const delta = 0.18;
    if (event.key === "ArrowLeft") wantedLook.x -= delta;
    else if (event.key === "ArrowRight") wantedLook.x += delta;
    else if (event.key === "ArrowUp") wantedLook.y += delta;
    else if (event.key === "ArrowDown") wantedLook.y -= delta;
    else if (event.key === "Home") wantedLook.set(0, 0);
    else return;
    event.preventDefault();
    wantedLook.clamp(new THREE.Vector2(-1, -0.6), new THREE.Vector2(1, 0.6));
    dirty = true;
  });
  function updateWalkTarget() {
    currentTarget.set(
      currentPosition.x + Math.sin(viewYaw) * Math.cos(viewPitch),
      currentPosition.y + Math.sin(viewPitch),
      currentPosition.z - Math.cos(viewYaw) * Math.cos(viewPitch),
    );
    const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    setText("[data-compass]", directions[((Math.round(yaw / (Math.PI / 4)) % 8) + 8) % 8]!);
    dirty = true;
  }
  function matchRoomCamera() {
    const direction = currentTarget.clone().sub(currentPosition).normalize();
    yaw = viewYaw = Math.atan2(direction.x, -direction.z);
    pitch = viewPitch = Math.asin(THREE.MathUtils.clamp(direction.y, -1, 1));
    const safe = safeStart(currentPosition, world.collisions);
    currentPosition.set(safe.x, currentPosition.y, safe.z);
    updateWalkTarget();
  }
  function setExploring(active: boolean, returnToRoom = true) {
    const wasExploring = exploring;
    exploring = active && !!currentRoom && !reduce();
    host!.dataset.exploring = String(exploring);
    exploreToggle?.setAttribute("aria-pressed", String(exploring));
    setText("[data-explore-label]", exploring ? "Room view" : "Free explore");
    setText(
      "[data-explore-help]",
      exploring
        ? touch
          ? "Joystick to walk · drag to look · pinch to zoom"
          : "WASD walk · arrows turn · drag to look · Esc stop"
        : "Choose a room, or make your own way.",
    );
    if (walkControls) walkControls.hidden = !exploring;
    if (resetButton) resetButton.hidden = !exploring;
    stopInput();
    document
      .querySelectorAll<HTMLElement>(".spatial-object-list [data-room-object]")
      .forEach((el) => {
        el.hidden = !exploring && el.dataset.roomObject !== currentRoom;
      });
    setText("[data-object-list-label]", exploring ? "Objects in the home" : "Objects in this room");
    setText(
      "[data-current-room]",
      exploring
        ? "Exploring / at your own pace"
        : currentRoom
          ? `Inside / ${rooms[currentRoom]!.name}`
          : "At the garden gate",
    );
    if (exploring) {
      if (!transition) matchRoomCamera();
      wantedLook.set(0, 0);
      look.set(0, 0);
      document.querySelector<HTMLDetailsElement>(".spatial-object-list")?.removeAttribute("open");
      if (returnToRoom) canvas!.focus({ preventScroll: true });
      setText(
        "[data-spatial-announcement]",
        "Free exploration. Use W A S D to walk, arrow keys to turn, or the touch joystick. Escape returns to room view.",
      );
    } else if (wasExploring && returnToRoom && rooms[currentRoom]) {
      moveTo(vector(rooms[currentRoom]!.position), vector(rooms[currentRoom]!.target));
      exploreToggle?.focus({ preventScroll: true });
    }
    dirty = true;
  }
  exploreToggle?.addEventListener("click", () => {
    wantsExplore = !exploring;
    setExploring(wantsExplore);
  });
  resetButton?.addEventListener("click", () => navigate("main-room"));
  const movementKeys = [
    "w",
    "a",
    "s",
    "d",
    "arrowleft",
    "arrowright",
    "arrowup",
    "arrowdown",
    "q",
    "e",
  ];
  window.addEventListener("keydown", (event) => {
    if (!exploring || dialog.open || reduce()) return;
    if (event.key === "Escape") {
      event.preventDefault();
      wantsExplore = false;
      setExploring(false);
      return;
    }
    // Leave keyboard navigation of menus and form controls entirely native.
    if (document.activeElement !== canvas) return;
    const key = event.key.toLowerCase();
    if (!movementKeys.includes(key)) return;
    event.preventDefault();
    held.add(key);
  });
  window.addEventListener("keyup", (event) => held.delete(event.key.toLowerCase()));
  window.addEventListener("blur", stopInput);
  canvas.addEventListener("blur", stopInput);
  document.addEventListener("visibilitychange", () => {
    stopInput();
    if (!document.hidden) dirty = true;
  });
  let joystickPointer: number | null = null;
  function updateJoystick(event: PointerEvent) {
    if (!joystickPad || event.pointerId !== joystickPointer) return;
    const rect = joystickPad.getBoundingClientRect();
    joystick.set(
      (event.clientX - rect.left - rect.width / 2) / 34,
      -(event.clientY - rect.top - rect.height / 2) / 34,
    );
    if (joystick.length() > 1) joystick.normalize();
    if (joystickKnob)
      joystickKnob.style.transform = `translate(calc(-50% + ${joystick.x * 28}px), calc(-50% - ${joystick.y * 28}px))`;
  }
  joystickPad?.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    canvas!.focus({ preventScroll: true });
    joystickPointer = event.pointerId;
    joystickPad.setPointerCapture(event.pointerId);
    updateJoystick(event);
  });
  joystickPad?.addEventListener("pointermove", updateJoystick);
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
    joystickPad?.addEventListener(name, () => {
      joystickPointer = null;
      joystick.set(0, 0);
      if (joystickKnob) joystickKnob.style.transform = "translate(-50%, -50%)";
    });
  document.querySelectorAll<HTMLButtonElement>("[data-turn]").forEach((button) => {
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      canvas!.focus({ preventScroll: true });
      button.setPointerCapture(event.pointerId);
      turn = Number(button.dataset.turn);
    });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
      button.addEventListener(name, () => {
        turn = 0;
      });
    button.addEventListener("click", (event) => {
      if (event.detail === 0 && exploring) {
        yaw += (Number(button.dataset.turn) * Math.PI) / 8;
        updateWalkTarget();
      }
    });
  });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    stopInput();
    root.dataset.world = "unavailable";
    host!.dataset.houseState = "outside";
    canvas!.tabIndex = -1;
    if (dialog.open) dialog.close();
    document.querySelector("[data-enter-house]")?.setAttribute("href", "#inside");
    setText(
      "[data-house-loading]",
      "Your browser paused the 3D view. Explore the home in words below.",
    );
  });
  canvas.addEventListener("webglcontextrestored", () => location.reload());
  const labels = [...document.querySelectorAll<HTMLElement>("[data-hotspot]")];
  const projected = new THREE.Vector3();
  let gateAngle = 0,
    animationFrame = 0,
    previousTime = performance.now();
  function frame(time: number) {
    animationFrame = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (time - previousTime) / 1000));
    previousTime = time;
    if (document.hidden || root.dataset.world === "unavailable") return;
    if (transition) {
      const t = Math.min(1, (time - transition.start) / transition.duration);
      const eased = t * t * (3 - 2 * t);
      currentPosition.lerpVectors(transition.from, transition.to, eased);
      currentTarget.lerpVectors(transition.fromTarget, transition.toTarget, eased);
      if (transition.entry) {
        const path = new THREE.CatmullRomCurve3([
          transition.from,
          new THREE.Vector3(1, 4, 15),
          new THREE.Vector3(0, 2.5, 6),
          transition.to,
        ]);
        currentPosition.copy(path.getPoint(eased));
        if (world.roof.visible && t >= 0.35) renderer.shadowMap.needsUpdate = true;
        world.roof.visible = t < 0.35;
      }
      if (t === 1) {
        transition = null;
        if (exploring && !focused && !explorationReturn) matchRoomCamera();
      }
      dirty = true;
    }
    if (exploring && !focused && !transition && !reduce()) {
      let side = Number(held.has("d")) - Number(held.has("a")) + joystick.x;
      let forward = Number(held.has("w")) - Number(held.has("s")) + joystick.y;
      const rotation =
        Number(held.has("arrowright") || held.has("e")) -
        Number(held.has("arrowleft") || held.has("q")) +
        turn;
      const vertical = Number(held.has("arrowup")) - Number(held.has("arrowdown"));
      const inputLength = Math.max(1, Math.hypot(side, forward));
      const blend = 1 - Math.exp(-24 * dt);
      walkSpeed.x = THREE.MathUtils.lerp(walkSpeed.x, side / inputLength, blend);
      walkSpeed.y = THREE.MathUtils.lerp(walkSpeed.y, forward / inputLength, blend);
      side = Math.abs(walkSpeed.x) > 0.005 ? walkSpeed.x : 0;
      forward = Math.abs(walkSpeed.y) > 0.005 ? walkSpeed.y : 0;
      if (side || forward || rotation || vertical) {
        yaw += rotation * dt * 1.25;
        pitch = THREE.MathUtils.clamp(pitch + vertical * dt * 0.7, -0.65, 0.65);
        const next = walk(
          currentPosition,
          (Math.cos(yaw) * side + Math.sin(yaw) * forward) * dt * 2.5,
          (Math.sin(yaw) * side - Math.cos(yaw) * forward) * dt * 2.5,
          world.collisions,
        );
        currentPosition.x = next.x;
        currentPosition.z = next.z;
        updateWalkTarget();
      }
    }
    if (exploring && !focused && !transition && !reduce()) {
      const blend = 1 - Math.exp(-18 * dt);
      if (Math.abs(yaw - viewYaw) + Math.abs(pitch - viewPitch) > 0.0001) {
        viewYaw = THREE.MathUtils.lerp(viewYaw, yaw, blend);
        viewPitch = THREE.MathUtils.lerp(viewPitch, pitch, blend);
        updateWalkTarget();
      }
    }
    const nextZoom = focused ? 1 : zoomTarget;
    if (Math.abs(camera.zoom - nextZoom) > 0.0001) {
      camera.zoom = reduce() ? nextZoom : THREE.MathUtils.damp(camera.zoom, nextZoom, 20, dt);
      camera.updateProjectionMatrix();
      dirty = true;
    }
    const targetGate = currentRoom ? -Math.PI * 0.52 : 0;
    if (Math.abs(gateAngle - targetGate) > 0.005) {
      gateAngle = reduce() ? targetGate : THREE.MathUtils.lerp(gateAngle, targetGate, 0.08);
      world.gate.rotation.y = gateAngle;
      renderer.shadowMap.needsUpdate = true;
      dirty = true;
    }
    if (look.distanceTo(wantedLook) > 0.001) {
      look.lerp(wantedLook, 0.07);
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    camera.position.copy(currentPosition);
    const target = currentTarget.clone();
    if (currentRoom && !focused && !transition && !exploring) {
      const forward = target.clone().sub(currentPosition).normalize();
      const right = new THREE.Vector3()
        .crossVectors(forward, new THREE.Vector3(0, 1, 0))
        .normalize();
      target.addScaledVector(right, look.x * 1.3);
      target.y += look.y;
    }
    camera.lookAt(target);
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    if (!rendered) {
      rendered = true;
      root.dataset.world = "ready";
      canvas!.tabIndex = 0;
      setText("[data-house-loading]", "The door is open.");
    }
    const rect = canvas!.getBoundingClientRect();
    labels.forEach((label) => {
      if (focused) return;
      const id = label.dataset.hotspot!;
      const point = points[id];
      if (
        !point ||
        (!exploring && !rooms[currentRoom]?.objects.includes(id)) ||
        (exploring && currentPosition.distanceTo(point) > 7)
      ) {
        label.hidden = true;
        return;
      }
      projected.copy(point).project(camera);
      const x = (projected.x * 0.5 + 0.5) * rect.width + rect.left,
        y = (-projected.y * 0.5 + 0.5) * rect.height + rect.top;
      label.hidden =
        projected.z > 1 ||
        projected.z < -1 ||
        x < 30 ||
        x > innerWidth - 30 ||
        y < 95 ||
        y > innerHeight - 110;
      label.style.left = `${Math.min(innerWidth - 32, Math.max(32, x))}px`;
      label.style.top = `${y}px`;
      label.dataset.labelSide = x > innerWidth / 2 ? "left" : "right";
      if (x < 140) label.dataset.labelAlign = "start";
      else if (x > innerWidth - 140) label.dataset.labelAlign = "end";
      else delete label.dataset.labelAlign;
    });
  }
  frame(performance.now());
  const initial = readRoomHash();
  if (rooms[initial]) navigate(initial, false);
  window.addEventListener("pageshow", () => {
    dirty = true;
  });
  window.addEventListener("pagehide", (event: PageTransitionEvent) => {
    if (event.persisted) return;
    cancelAnimationFrame(animationFrame);
    renderer.dispose();
  });
}
