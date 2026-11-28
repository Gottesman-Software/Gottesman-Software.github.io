import Phaser from "phaser";

const GAME_WIDTH = 960;
const GAME_HEIGHT = 540;
const LEVEL_NAMES = ["Detector floor", "Superposition bridge", "Entangled crossings"];

class QuantumDevilScene extends Phaser.Scene {
  constructor(callbacks) {
    super({ key: "quantum-devil" });
    this.callbacks = callbacks;
  }

  init(data = {}) {
    this.levelIndex = data.levelIndex ?? 0;
    this.deaths = data.deaths ?? 0;
    this.phase = data.phase ?? 0;
    this.completed = false;
    this.dying = false;
    this.external = { left: false, right: false };
    this.pendingJump = false;
  }

  create() {
    try {
      this.drawBackground();
      this.createWorld();
      this.createKeyboard();
      this.emitState();
      this.callbacks.onReady?.();
    } catch (error) {
      this.callbacks.onError?.(error instanceof Error ? error.message : "Game initialization failed.");
    }
  }

  drawBackground() {
    this.cameras.main.setBackgroundColor("#05070b");
    const grid = this.add.graphics();
    grid.lineStyle(1, 0x163044, 0.45);
    for (let x = 0; x <= GAME_WIDTH; x += 48) {
      grid.lineBetween(x, 0, x, GAME_HEIGHT);
    }
    for (let y = 0; y <= GAME_HEIGHT; y += 48) {
      grid.lineBetween(0, y, GAME_WIDTH, y);
    }

    const wave = this.add.graphics();
    wave.lineStyle(2, 0x22d3ee, 0.16);
    wave.beginPath();
    for (let x = 0; x <= GAME_WIDTH; x += 8) {
      const y = 165 + Math.sin(x / 38) * 22;
      x === 0 ? wave.moveTo(x, y) : wave.lineTo(x, y);
    }
    wave.strokePath();
  }

  createWorld() {
    this.platforms = this.physics.add.staticGroup();
    this.hazards = this.physics.add.staticGroup();
    this.phasePlatforms = [];

    this.addHazard(GAME_WIDTH / 2, GAME_HEIGHT - 4, GAME_WIDTH, 8);
    this.add.text(28, 24, `0${this.levelIndex + 1} / 03`, {
      color: "#22d3ee",
      fontFamily: "Roboto Mono, monospace",
      fontSize: "14px",
      fontStyle: "bold",
    });
    this.add.text(28, 48, LEVEL_NAMES[this.levelIndex].toUpperCase(), {
      color: "#f8fafc",
      fontFamily: "Arial, sans-serif",
      fontSize: "22px",
      fontStyle: "bold",
    });

    if (this.levelIndex === 0) {
      this.buildDetectorLevel();
    } else if (this.levelIndex === 1) {
      this.buildSuperpositionLevel();
    } else {
      this.buildEntanglementLevel();
    }

    this.player = this.add.rectangle(this.spawn.x, this.spawn.y, 28, 34, 0xf8fafc);
    this.player.setStrokeStyle(3, 0x22d3ee, 1);
    this.physics.add.existing(this.player);
    this.player.body.setCollideWorldBounds(true);
    this.player.body.setMaxVelocity(290, 720);
    this.player.body.setDragX(900);

    this.physics.add.collider(this.player, this.platforms);
    this.physics.add.overlap(this.player, this.hazards, () => this.failLevel());
    this.physics.add.overlap(this.player, this.goal, () => this.finishLevel());

    this.instruction = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 26, this.levelInstruction(), {
      color: "#a8bac9",
      fontFamily: "Roboto Mono, monospace",
      fontSize: "12px",
      align: "center",
    }).setOrigin(0.5);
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

  addPlatform(x, y, width, height = 22, color = 0x183047) {
    const platform = this.add.rectangle(x, y, width, height, color, 1);
    platform.setStrokeStyle(1, 0x4c718c, 0.8);
    this.platforms.add(platform);
    platform.body.updateFromGameObject();
    return platform;
  }

  addPhasePlatform(x, y, width, requiredPhase) {
    const color = requiredPhase === 0 ? 0x22d3ee : 0x8b5cf6;
    const platform = this.add.rectangle(x, y, width, 20, color, 0.9);
    platform.setStrokeStyle(2, color, 1);
    this.platforms.add(platform);
    platform.body.updateFromGameObject();
    this.phasePlatforms.push({ platform, requiredPhase, color });
    return platform;
  }

  addHazard(x, y, width, height = 22) {
    const hazard = this.add.rectangle(x, y, width, height, 0xff4f78, 0.82);
    hazard.setStrokeStyle(2, 0xff9caf, 0.9);
    this.hazards.add(hazard);
    hazard.body.updateFromGameObject();
    return hazard;
  }

  addGoal(x, y) {
    const glow = this.add.circle(x, y, 31, 0x22d3ee, 0.12);
    this.tweens.add({ targets: glow, alpha: 0.42, scale: 1.22, yoyo: true, repeat: -1, duration: 850 });
    const goal = this.add.rectangle(x, y, 34, 58, 0x071019, 1);
    goal.setStrokeStyle(3, 0x22d3ee, 1);
    this.physics.add.existing(goal, true);
    this.goal = goal;
    this.add.text(x, y - 48, "EXIT", {
      color: "#22d3ee",
      fontFamily: "Roboto Mono, monospace",
      fontSize: "10px",
      fontStyle: "bold",
    }).setOrigin(0.5);
  }

  buildDetectorLevel() {
    this.spawn = { x: 70, y: 440 };
    this.addPlatform(130, 500, 260, 80);
    this.collapsePlatform = this.addPlatform(370, 478, 150, 22, 0x24425b);
    this.addPlatform(705, 500, 510, 80);
    this.addGoal(892, 430);
    this.detectorTriggered = false;
    this.detectorLine = this.add.rectangle(300, 430, 3, 115, 0x22d3ee, 0.42);
    this.add.text(283, 360, "DET", {
      color: "#22d3ee",
      fontFamily: "Roboto Mono, monospace",
      fontSize: "10px",
    });
  }

  buildSuperpositionLevel() {
    this.spawn = { x: 70, y: 440 };
    this.phase = 0;
    this.addPlatform(105, 500, 210, 80);
    this.addPlatform(840, 500, 240, 80);
    this.addHazard(465, 524, 510, 24);
    this.addPhasePlatform(320, 388, 170, 1);
    this.addPhasePlatform(545, 388, 170, 1);
    this.addPhasePlatform(320, 285, 170, 0);
    this.addPhasePlatform(545, 285, 170, 0);
    this.addGoal(885, 430);
    this.applyPhase();
  }

  buildEntanglementLevel() {
    this.spawn = { x: 70, y: 440 };
    this.phase = 0;
    this.addPlatform(110, 500, 220, 80);
    this.addPlatform(480, 480, 180, 40);
    this.addPlatform(850, 500, 220, 80);
    this.addPhasePlatform(305, 440, 170, 0);
    this.addPhasePlatform(655, 440, 170, 1);
    this.add.text(400, 344, "ENTANGLED PAIR", {
      color: "#8bdcf3",
      fontFamily: "Roboto Mono, monospace",
      fontSize: "11px",
    });
    this.addGoal(900, 430);
    this.applyPhase();
  }

  levelInstruction() {
    if (this.levelIndex === 0) {
      return "The detector changes the floor. Keep moving.";
    }
    if (this.levelIndex === 1) {
      return "Press M to collapse the bridge into the reachable path.";
    }
    return "The bridges are entangled. Cross one, measure, then cross the other.";
  }

  applyPhase() {
    this.phasePlatforms.forEach(({ platform, requiredPhase, color }) => {
      const active = requiredPhase === this.phase;
      platform.body.enable = active;
      platform.setFillStyle(color, active ? 0.9 : 0.12);
      platform.setStrokeStyle(active ? 3 : 1, color, active ? 1 : 0.42);
    });
    this.cameras.main.flash(90, this.phase ? 139 : 34, this.phase ? 92 : 211, this.phase ? 246 : 238, false);
    this.emitState();
  }

  measure() {
    if (this.completed || this.dying || this.levelIndex === 0) {
      return;
    }
    this.phase = this.phase === 0 ? 1 : 0;
    this.applyPhase();
  }

  triggerDetector() {
    if (this.detectorTriggered || !this.collapsePlatform) {
      return;
    }
    this.detectorTriggered = true;
    this.detectorLine.setFillStyle(0xff4f78, 0.75);
    this.tweens.add({
      targets: this.collapsePlatform,
      alpha: 0,
      y: this.collapsePlatform.y + 24,
      duration: 360,
      onComplete: () => {
        this.collapsePlatform.body.enable = false;
      },
    });
  }

  failLevel() {
    if (this.dying || this.completed) {
      return;
    }
    this.dying = true;
    this.deaths += 1;
    this.player.body.enable = false;
    this.player.setFillStyle(0xff4f78, 1);
    this.cameras.main.shake(180, 0.012);
    this.time.delayedCall(360, () => {
      this.scene.restart({ levelIndex: this.levelIndex, deaths: this.deaths, phase: 0 });
    });
  }

  finishLevel() {
    if (this.dying || this.completed) {
      return;
    }
    this.dying = true;
    this.player.body.enable = false;
    this.cameras.main.flash(180, 34, 211, 238, false);
    if (this.levelIndex < LEVEL_NAMES.length - 1) {
      this.time.delayedCall(420, () => {
        this.scene.restart({ levelIndex: this.levelIndex + 1, deaths: this.deaths, phase: 0 });
      });
      return;
    }

    this.completed = true;
    this.dying = false;
    this.physics.pause();
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, 560, 210, 0x071019, 0.96)
      .setStrokeStyle(2, 0x22d3ee, 1);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 42, "EXPERIMENT COMPLETE", {
      color: "#f8fafc",
      fontFamily: "Arial, sans-serif",
      fontSize: "30px",
      fontStyle: "bold",
    }).setOrigin(0.5);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 15, `Retries: ${this.deaths}  ·  Press R to replay`, {
      color: "#8bdcf3",
      fontFamily: "Roboto Mono, monospace",
      fontSize: "14px",
    }).setOrigin(0.5);
    this.emitState();
  }

  emitState() {
    this.callbacks.onState?.({
      level: this.levelIndex + 1,
      levelName: LEVEL_NAMES[this.levelIndex],
      phase: `|${this.phase}>`,
      deaths: this.deaths,
      completed: this.completed,
    });
  }

  receiveInput(action, pressed = true) {
    if (action === "left" || action === "right") {
      this.external[action] = pressed;
    } else if (pressed && action === "jump") {
      this.pendingJump = true;
    } else if (pressed && action === "measure") {
      this.measure();
    } else if (pressed && action === "restart") {
      this.scene.restart({ levelIndex: this.completed ? 0 : this.levelIndex, deaths: this.deaths, phase: 0 });
    }
  }

  update() {
    if (!this.player?.body || this.completed || this.dying) {
      if (Phaser.Input.Keyboard.JustDown(this.keys?.restart)) {
        this.scene.restart({ levelIndex: this.completed ? 0 : this.levelIndex, deaths: this.deaths, phase: 0 });
      }
      return;
    }

    const movingLeft = this.cursors.left.isDown || this.keys.left.isDown || this.external.left;
    const movingRight = this.cursors.right.isDown || this.keys.right.isDown || this.external.right;
    if (movingLeft === movingRight) {
      this.player.body.setAccelerationX(0);
    } else {
      this.player.body.setAccelerationX(movingLeft ? -1200 : 1200);
    }

    const grounded = this.player.body.blocked.down || this.player.body.touching.down;
    const keyboardJump = Phaser.Input.Keyboard.JustDown(this.cursors.up)
      || Phaser.Input.Keyboard.JustDown(this.keys.jump)
      || Phaser.Input.Keyboard.JustDown(this.keys.space);
    if ((keyboardJump || this.pendingJump) && grounded) {
      this.player.body.setVelocityY(-540);
    }
    this.pendingJump = false;

    if (Phaser.Input.Keyboard.JustDown(this.keys.measure)) {
      this.measure();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.restart)) {
      this.scene.restart({ levelIndex: this.levelIndex, deaths: this.deaths, phase: 0 });
    }
    if (this.levelIndex === 0 && this.player.x > 300) {
      this.triggerDetector();
    }
    if (this.player.y > GAME_HEIGHT - 4) {
      this.failLevel();
    }
  }
}

export function createQuantumDevilGame(container, callbacks = {}) {
  const scene = new QuantumDevilScene(callbacks);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: container,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    transparent: false,
    backgroundColor: "#05070b",
    physics: {
      default: "arcade",
      arcade: {
        gravity: { y: 1000 },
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
