import Phaser from "phaser";

const GAME_WIDTH = 800;
const GAME_HEIGHT = 600;
const RENDER_SCALE = 2;
const WORLD_HEIGHT = 3300;
const START_Y = 3090;
const ZONE_NAMES = ["Detector ascent", "Superposition shaft", "Entangled summit"];
const CHECKPOINTS = [
  { x: 90, y: START_Y },
  { x: 400, y: 2240 },
  { x: 400, y: 1200 },
];

class QuantumDevilScene extends Phaser.Scene {
  constructor(callbacks) {
    super({ key: "quantum-devil" });
    this.callbacks = callbacks;
  }

  init(data = {}) {
    this.deaths = data.deaths ?? 0;
    this.checkpointZone = data.checkpointZone ?? 0;
    this.zoneIndex = this.checkpointZone;
    this.phase = 0;
    this.completed = false;
    this.dying = false;
    this.external = { left: false, right: false };
    this.pendingJump = false;
    this.lastGroundedAt = 0;
    this.jumpBufferedUntil = 0;
    this.lastStatusKey = "";
  }

  create() {
    try {
      this.physics.world.setBounds(0, 0, GAME_WIDTH, WORLD_HEIGHT);
      this.drawBackground();
      this.createCharacterTextures();
      this.createTower();
      this.createPlayer();
      this.createKeyboard();
      this.createProgressRail();
      this.configureCamera();
      this.applyPhase(false);
      this.emitState(true);
      this.callbacks.onReady?.();
    } catch (error) {
      this.callbacks.onError?.(error instanceof Error ? error.message : "Game initialization failed.");
    }
  }

  drawBackground() {
    this.cameras.main.setBackgroundColor("#03070b");
    const bands = [
      { y: 2675, height: 1250, color: 0x07131d, accent: 0x22d3ee },
      { y: 1775, height: 550, color: 0x0a1020, accent: 0x7c6cff },
      { y: 650, height: 1700, color: 0x07151a, accent: 0x35e0b8 },
    ];

    bands.forEach(({ y, height, color, accent }) => {
      this.add.rectangle(GAME_WIDTH / 2, y, GAME_WIDTH, height, color, 1).setDepth(-12);
      this.add.rectangle(8, y, 4, height - 40, accent, 0.52).setDepth(-11);
    });

    const grid = this.add.graphics().setDepth(-10);
    grid.lineStyle(1, 0x173044, 0.36);
    for (let x = 0; x <= GAME_WIDTH; x += 50) {
      grid.lineBetween(x, 0, x, WORLD_HEIGHT);
    }
    for (let y = 0; y <= WORLD_HEIGHT; y += 50) {
      grid.lineBetween(0, y, GAME_WIDTH, y);
    }

    const waves = this.add.graphics().setDepth(-9);
    [2840, 1880, 780].forEach((baseline, index) => {
      waves.lineStyle(2, index === 1 ? 0x8b5cf6 : 0x22d3ee, 0.18);
      waves.beginPath();
      for (let x = 0; x <= GAME_WIDTH; x += 8) {
        const y = baseline + Math.sin(x / 38) * 22;
        x === 0 ? waves.moveTo(x, y) : waves.lineTo(x, y);
      }
      waves.strokePath();
    });
  }

  createCharacterTextures() {
    const makeFrame = (key, leftFoot, rightFoot, airborne = false) => {
      const graphics = this.make.graphics({ x: 0, y: 0, add: false });
      graphics.fillStyle(0x22d3ee, 0.16);
      graphics.fillRoundedRect(1, 3, 44, 44, 8);
      graphics.lineStyle(3, 0x22d3ee, 1);
      graphics.fillStyle(0x07131d, 1);
      graphics.fillRoundedRect(5, 5, 36, 38, 6);
      graphics.strokeRoundedRect(5, 5, 36, 38, 6);
      graphics.fillStyle(0xf8fafc, 1);
      graphics.fillRect(13, airborne ? 17 : 15, 6, 8);
      graphics.fillRect(27, airborne ? 17 : 15, 6, 8);
      graphics.fillStyle(0x22d3ee, 1);
      graphics.fillRect(15, airborne ? 19 : 17, 2, 4);
      graphics.fillRect(29, airborne ? 19 : 17, 2, 4);
      graphics.lineStyle(2, 0x8bdcf3, 1);
      graphics.lineBetween(15, 31, 31, 31);
      graphics.fillStyle(0xf8fafc, 1);
      graphics.fillRect(8 + leftFoot, 43, 12, 5);
      graphics.fillRect(26 + rightFoot, 43, 12, 5);
      graphics.generateTexture(key, 46, 50);
      graphics.destroy();
    };

    makeFrame("qd-block-idle", 0, 0);
    makeFrame("qd-block-run-a", -3, 2);
    makeFrame("qd-block-run-b", 2, -3);
    makeFrame("qd-block-jump", 2, -2, true);

    if (!this.anims.exists("qd-block-run")) {
      this.anims.create({
        key: "qd-block-run",
        frames: [{ key: "qd-block-run-a" }, { key: "qd-block-run-b" }],
        frameRate: 9,
        repeat: -1,
      });
    }
  }

  createTower() {
    this.platforms = this.physics.add.staticGroup();
    this.hazards = this.physics.add.staticGroup();
    this.phasePlatforms = [];

    this.addHazard(GAME_WIDTH / 2, WORLD_HEIGHT - 8, GAME_WIDTH, 16);
    this.addZoneLabel(2870, "01", "DETECTOR ASCENT", "Platforms collapse after observation.", 0x22d3ee);
    this.addZoneLabel(2200, "02", "SUPERPOSITION SHAFT", "Measure to select the next path.", 0x8b5cf6);
    this.addZoneLabel(1160, "03", "ENTANGLED SUMMIT", "Alternate the linked platform states.", 0x35e0b8);

    this.addPlatform(130, 3160, 260, 76, "checkpoint");
    this.addPlatform(270, 3000, 220, 22, "crumble");
    this.addPlatform(520, 2860, 220);
    this.addPlatform(280, 2720, 220, 22, "crumble");
    this.addPlatform(520, 2580, 220);
    this.addPlatform(280, 2440, 220, 22, "crumble");
    this.addPlatform(400, 2300, 650, 26, "checkpoint");

    this.addPhasePlatform(180, 2160, 190, 0);
    this.addPlatform(440, 2020, 190);
    this.addPhasePlatform(620, 1880, 190, 1);
    this.addPlatform(390, 1740, 190);
    this.addPhasePlatform(175, 1600, 190, 0);
    this.addPlatform(420, 1460, 190);
    this.addPhasePlatform(620, 1320, 190, 1);
    this.addPlatform(400, 1260, 650, 26, "checkpoint");

    this.addPhasePlatform(180, 1100, 190, 0, true);
    this.addPlatform(420, 960, 180);
    this.addPhasePlatform(620, 820, 190, 1, true);
    this.addPlatform(420, 680, 180);
    this.addPhasePlatform(180, 540, 190, 0, true);
    this.addPlatform(420, 400, 180);
    this.addPhasePlatform(610, 270, 190, 1, true);
    this.addPlatform(410, 140, 260, 24, "summit");
    this.addGoal(410, 78);
  }

  addZoneLabel(y, number, title, subtitle, color) {
    this.add.text(30, y - 56, `${number} / 03`, {
      color: `#${color.toString(16).padStart(6, "0")}`,
      fontFamily: "Roboto Mono, monospace",
      fontSize: "13px",
      fontStyle: "bold",
      resolution: 2,
    });
    this.add.text(30, y - 32, title, {
      color: "#f8fafc",
      fontFamily: "Arial, sans-serif",
      fontSize: "25px",
      fontStyle: "bold",
      resolution: 2,
    });
    this.add.text(30, y + 2, subtitle, {
      color: "#8ba2b5",
      fontFamily: "Roboto Mono, monospace",
      fontSize: "11px",
      resolution: 2,
    });
  }

  addPlatform(x, y, width, height = 22, kind = "neutral") {
    const colors = {
      neutral: 0x173149,
      crumble: 0x24445a,
      checkpoint: 0x123c43,
      summit: 0x174f45,
    };
    const platform = this.add.rectangle(x, y, width, height, colors[kind] ?? colors.neutral, 1);
    platform.setStrokeStyle(kind === "checkpoint" ? 2 : 1, kind === "checkpoint" ? 0x35e0b8 : 0x5a8099, 0.9);
    platform.setData("kind", kind);
    this.platforms.add(platform);
    platform.body.updateFromGameObject();

    if (kind === "crumble") {
      this.add.rectangle(x, y - 7, width - 20, 2, 0xff6b8a, 0.42);
    }
    if (kind === "checkpoint") {
      this.add.text(x, y - 28, "CHECKPOINT", {
        color: "#35e0b8",
        fontFamily: "Roboto Mono, monospace",
        fontSize: "9px",
        resolution: 2,
      }).setOrigin(0.5);
    }
    return platform;
  }

  addPhasePlatform(x, y, width, requiredPhase, entangled = false) {
    const color = requiredPhase === 0 ? 0x22d3ee : 0x8b5cf6;
    const platform = this.add.rectangle(x, y, width, 20, color, 0.9);
    platform.setStrokeStyle(2, color, 1);
    platform.setData("kind", "phase");
    this.platforms.add(platform);
    platform.body.updateFromGameObject();
    this.phasePlatforms.push({ platform, requiredPhase, color });

    const label = entangled ? `E${requiredPhase}` : `|${requiredPhase}>`;
    this.add.text(x, y - 25, label, {
      color: `#${color.toString(16).padStart(6, "0")}`,
      fontFamily: "Roboto Mono, monospace",
      fontSize: "10px",
      fontStyle: "bold",
      resolution: 2,
    }).setOrigin(0.5);
    return platform;
  }

  addHazard(x, y, width, height = 20) {
    const hazard = this.add.rectangle(x, y, width, height, 0xff4f78, 0.82);
    hazard.setStrokeStyle(2, 0xff9caf, 0.9);
    this.hazards.add(hazard);
    hazard.body.updateFromGameObject();
    return hazard;
  }

  addGoal(x, y) {
    const glow = this.add.circle(x, y, 38, 0x35e0b8, 0.12);
    this.tweens.add({ targets: glow, alpha: 0.44, scale: 1.2, yoyo: true, repeat: -1, duration: 800 });
    const goal = this.add.rectangle(x, y, 42, 70, 0x071019, 1);
    goal.setStrokeStyle(3, 0x35e0b8, 1);
    this.physics.add.existing(goal, true);
    this.goal = goal;
    this.add.text(x, y - 56, "SUMMIT", {
      color: "#35e0b8",
      fontFamily: "Roboto Mono, monospace",
      fontSize: "11px",
      fontStyle: "bold",
      resolution: 2,
    }).setOrigin(0.5);
  }

  createPlayer() {
    const spawn = CHECKPOINTS[this.checkpointZone];
    this.playerGlow = this.add.circle(spawn.x, spawn.y, 35, 0x22d3ee, 0.1).setDepth(8);
    this.player = this.physics.add.sprite(spawn.x, spawn.y, "qd-block-idle").setDepth(10);
    this.player.body.setSize(34, 46).setOffset(6, 3);
    this.player.body.setCollideWorldBounds(true);
    this.player.body.setMaxVelocity(310, 760);
    this.player.body.setDragX(1050);

    this.physics.add.collider(this.player, this.platforms, (player, platform) => {
      this.handlePlatformContact(player, platform);
    });
    this.physics.add.overlap(this.player, this.hazards, () => this.failRun());
    this.physics.add.overlap(this.player, this.goal, () => this.finishRun());
  }

  createKeyboard() {
    this.cursors = this.input.keyboard.createCursorKeys();
    this.keys = this.input.keyboard.addKeys({
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
      jump: Phaser.Input.Keyboard.KeyCodes.W,
      measure: Phaser.Input.Keyboard.KeyCodes.M,
      restart: Phaser.Input.Keyboard.KeyCodes.R,
      space: Phaser.Input.Keyboard.KeyCodes.SPACE,
    });
  }

  createProgressRail() {
    this.add.rectangle(GAME_WIDTH - 22, GAME_HEIGHT / 2, 3, GAME_HEIGHT - 84, 0x5a8099, 0.38)
      .setScrollFactor(0)
      .setDepth(30);
    this.progressMarker = this.add.rectangle(GAME_WIDTH - 22, GAME_HEIGHT - 44, 10, 24, 0x22d3ee, 1)
      .setScrollFactor(0)
      .setDepth(31);
    this.add.text(GAME_WIDTH - 22, 20, "TOP", {
      color: "#8ba2b5",
      fontFamily: "Roboto Mono, monospace",
      fontSize: "8px",
      resolution: 2,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(31);
  }

  configureCamera() {
    this.cameras.main.setZoom(RENDER_SCALE);
    this.cameras.main.setBounds(0, 0, GAME_WIDTH, WORLD_HEIGHT);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.1, 0, 70);
    this.cameras.main.setDeadzone(GAME_WIDTH * 0.42, GAME_HEIGHT * 0.34);
    this.cameras.main.centerOn(GAME_WIDTH / 2, this.player.y - 90);
  }

  handlePlatformContact(player, platform) {
    if (platform.getData("kind") !== "crumble" || platform.getData("crumbling")) {
      return;
    }
    if (!(player.body.blocked.down || player.body.touching.down) || player.y > platform.y) {
      return;
    }

    platform.setData("crumbling", true);
    platform.setFillStyle(0xff4f78, 0.78);
    this.time.delayedCall(900, () => {
      this.tweens.add({
        targets: platform,
        alpha: 0,
        y: platform.y + 28,
        duration: 230,
        onComplete: () => {
          platform.body.enable = false;
        },
      });
    });
  }

  applyPhase(flash = true) {
    this.phasePlatforms.forEach(({ platform, requiredPhase, color }) => {
      const active = requiredPhase === this.phase;
      platform.body.enable = active;
      platform.setFillStyle(color, active ? 0.92 : 0.1);
      platform.setStrokeStyle(active ? 3 : 1, color, active ? 1 : 0.36);
    });
    if (flash) {
      this.cameras.main.flash(90, this.phase ? 139 : 34, this.phase ? 92 : 211, this.phase ? 246 : 238, false);
    }
    this.emitState(true);
  }

  measure() {
    if (this.completed || this.dying || this.zoneIndex === 0) {
      return;
    }
    this.phase = this.phase === 0 ? 1 : 0;
    this.applyPhase();
  }

  updateZoneAndCheckpoint() {
    let nextZone = 0;
    if (this.player.y < 1280) {
      nextZone = 2;
    } else if (this.player.y < 2320) {
      nextZone = 1;
    }

    if (nextZone > this.checkpointZone) {
      this.checkpointZone = nextZone;
      this.phase = 0;
      this.applyPhase();
    }
    if (nextZone !== this.zoneIndex) {
      this.zoneIndex = nextZone;
      this.emitState(true);
    }
  }

  failRun() {
    if (this.dying || this.completed) {
      return;
    }
    this.dying = true;
    this.deaths += 1;
    this.player.body.enable = false;
    this.player.setTint(0xff4f78);
    this.cameras.main.shake(170, 0.012);
    this.time.delayedCall(350, () => {
      this.scene.restart({ checkpointZone: this.checkpointZone, deaths: this.deaths });
    });
  }

  finishRun() {
    if (this.dying || this.completed) {
      return;
    }
    this.completed = true;
    this.dying = false;
    this.player.body.enable = false;
    this.physics.pause();
    this.cameras.main.flash(180, 53, 224, 184, false);

    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, 570, 220, 0x061019, 0.97)
      .setStrokeStyle(2, 0x35e0b8, 1)
      .setScrollFactor(0)
      .setDepth(50);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 46, "SUMMIT REACHED", {
      color: "#f8fafc",
      fontFamily: "Arial, sans-serif",
      fontSize: "31px",
      fontStyle: "bold",
      resolution: 2,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(51);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 15, `Retries: ${this.deaths}  ·  Press R to climb again`, {
      color: "#8be8d1",
      fontFamily: "Roboto Mono, monospace",
      fontSize: "14px",
      resolution: 2,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(51);
    this.emitState(true);
  }

  emitState(force = false) {
    const playerY = this.player?.y ?? START_Y;
    const altitude = Math.max(0, Math.min(100, Math.round(((START_Y - playerY) / (START_Y - 78)) * 100)));
    const state = {
      zone: this.zoneIndex + 1,
      zoneName: ZONE_NAMES[this.zoneIndex],
      phase: `|${this.phase}>`,
      deaths: this.deaths,
      altitude,
      completed: this.completed,
    };
    const key = `${state.zone}-${state.phase}-${state.deaths}-${state.altitude}-${state.completed}`;
    if (force || key !== this.lastStatusKey) {
      this.lastStatusKey = key;
      this.callbacks.onState?.(state);
    }
  }

  receiveInput(action, pressed = true) {
    if (action === "left" || action === "right") {
      this.external[action] = pressed;
    } else if (pressed && action === "jump") {
      this.pendingJump = true;
    } else if (pressed && action === "measure") {
      this.measure();
    } else if (pressed && action === "restart") {
      this.scene.restart({
        checkpointZone: this.completed ? 0 : this.checkpointZone,
        deaths: this.completed ? 0 : this.deaths,
      });
    }
  }

  update() {
    if (!this.player?.body || this.completed || this.dying) {
      if (Phaser.Input.Keyboard.JustDown(this.keys?.restart)) {
        this.scene.restart({ checkpointZone: 0, deaths: 0 });
      }
      return;
    }

    const movingLeft = this.cursors.left.isDown || this.keys.left.isDown || this.external.left;
    const movingRight = this.cursors.right.isDown || this.keys.right.isDown || this.external.right;
    if (movingLeft === movingRight) {
      this.player.body.setAccelerationX(0);
    } else {
      this.player.body.setAccelerationX(movingLeft ? -1400 : 1400);
      this.player.setFlipX(movingLeft);
    }

    const grounded = this.player.body.blocked.down || this.player.body.touching.down;
    const keyboardJump = Phaser.Input.Keyboard.JustDown(this.cursors.up)
      || Phaser.Input.Keyboard.JustDown(this.keys.jump)
      || Phaser.Input.Keyboard.JustDown(this.keys.space);
    if (grounded) {
      this.lastGroundedAt = this.time.now;
    }
    if (keyboardJump || this.pendingJump) {
      this.jumpBufferedUntil = this.time.now + 220;
    }
    const canUseCoyoteTime = this.time.now - this.lastGroundedAt <= 150;
    if (this.jumpBufferedUntil >= this.time.now && canUseCoyoteTime) {
      this.player.body.setVelocityY(-620);
      this.player.setTexture("qd-block-jump");
      this.player.setScale(0.94, 1.07);
      this.jumpBufferedUntil = 0;
      this.lastGroundedAt = 0;
    }
    this.pendingJump = false;

    if (!grounded) {
      this.player.anims.stop();
      this.player.setTexture("qd-block-jump");
    } else if (Math.abs(this.player.body.velocity.x) > 28) {
      this.player.setScale(1);
      this.player.play("qd-block-run", true);
    } else {
      this.player.anims.stop();
      this.player.setTexture("qd-block-idle");
      this.player.setScale(1);
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.measure)) {
      this.measure();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.restart)) {
      this.scene.restart({ checkpointZone: this.checkpointZone, deaths: this.deaths });
    }

    this.playerGlow.setPosition(this.player.x, this.player.y).setAlpha(grounded ? 0.1 : 0.2);
    this.updateZoneAndCheckpoint();

    const progress = Phaser.Math.Clamp((START_Y - this.player.y) / (START_Y - 78), 0, 1);
    this.progressMarker.y = GAME_HEIGHT - 44 - progress * (GAME_HEIGHT - 96);
    this.progressMarker.setFillStyle(this.zoneIndex === 2 ? 0x35e0b8 : this.phase ? 0x8b5cf6 : 0x22d3ee, 1);
    this.emitState();

    if (this.player.y > this.cameras.main.scrollY + GAME_HEIGHT + 115) {
      this.failRun();
    }
  }
}

export function createQuantumDevilGame(container, callbacks = {}) {
  const scene = new QuantumDevilScene(callbacks);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: container,
    width: GAME_WIDTH * RENDER_SCALE,
    height: GAME_HEIGHT * RENDER_SCALE,
    transparent: false,
    backgroundColor: "#03070b",
    physics: {
      default: "arcade",
      arcade: {
        gravity: { y: 1150 },
        debug: false,
      },
    },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    render: {
      antialias: true,
      pixelArt: false,
      roundPixels: true,
    },
    scene,
  });

  return {
    destroy() {
      game.destroy(true);
    },
    input(action, pressed = true) {
      const activeScene = game.scene.getScene("quantum-devil");
      activeScene?.receiveInput(action, pressed);
    },
  };
}
