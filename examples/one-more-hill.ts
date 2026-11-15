import { LocalPadHost, action } from "../src/index.js";

// Integrate these assignments into the existing game's fixed physics step.
// This executable example uses a fixed 60 Hz step and contains no networking in physics.
const host = await new LocalPadHost({
  address: "127.0.0.1",
  gameName: "One More Hill",
}).start();
console.log(host.hostUrl);
const vehicles = Array.from({ length: 4 }, () => ({
  steer: 0,
  throttle: 0,
  brake: 0,
  handbrake: false,
  cameraX: 0,
  winch: false,
  resets: 0,
}));
const loop = setInterval(() => {
  for (let i = 0; i < 4; i++) {
    const input = host.player(i + 1),
      vehicle = vehicles[i];
    vehicle.steer = action(input, "lx");
    vehicle.throttle = action(input, "rt");
    vehicle.brake = action(input, "lt");
    vehicle.handbrake = input.isHeld("A");
    vehicle.cameraX = input.rightStick.x;
    vehicle.winch = input.isHeld("X");
    if (input.wasPressed("B")) vehicle.resets++;
  }
  host.endFrame();
}, 1000 / 60);
host.on("disconnect", (playerId: number) =>
  console.log(`Player ${playerId} disconnected; game may pause here.`),
);
process.on("SIGINT", () => {
  clearInterval(loop);
  void host.stop();
});
