# Component spec library

These are the parts learners place in labs. They are **data**, not app code: each file is a JSON `ComponentSpec` (schema in `src/lab/specSchema.ts`) describing its 3D shapes, connection pins, behaviour model, editable values and explanation text.

```
specs/
  electronics/  resistor, capacitor, electrolytic, inductor, 5 LEDs, diode, zener, 9 V battery, DC supply,
                switch, potentiometer, ground, bulb, function generator + 5 instruments
  structural/   joint, 3 supports, point load + strain gauge, displacement probe, load cell
  mechanical/   motor, 5 spur gears, shaft, pulley, flywheel, load, bearing, crank-slider, spring-mass + 3 meters
```

## Using them

Staff import them in the app: **Admin → Component library → Import specs**. See `docs/SETUP.md` part 6.

## Editing

The files are generated from `scripts/build-specs.mjs` so shared pieces stay consistent. To change one:

1. Edit `scripts/build-specs.mjs`.
2. `node scripts/build-specs.mjs` (rewrites every JSON file).
3. `npx vitest run scripts` (every spec must pass `validateSpec` with no repairs).
4. Re-import in the admin page. Re-importing an id updates it.

You can also add hand-written JSON files here. Rules: `id` equals the file name, lower-case with hyphens. Units are millimetres. `model.type` must be one the lab's engine supports (`src/lab/validator.ts`, contract in `docs/MODELS.md`).

## What is not here yet

Transistors, op-amps and logic gates (no engine support yet), 3D structural sections, hydraulics. Structural members and wires are connections, not parts.
