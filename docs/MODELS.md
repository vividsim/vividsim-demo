# Behaviour model contract (engines <-> specs <-> UI)

When a part is placed, the lab copies the spec's `model` object (minus `type`) into `part.params`,
then applies learner edits on top. **Engines only see `Scene`** (parts with `type` + `params`,
connections), never the spec. So every engine must read params with sensible defaults.
Units are SI (V, A, ohm, F, H, W, N, m, Pa, kg, N*m, rad) unless noted. Positions (`part.pos`) are millimetres.

Engines are pure TypeScript (no DOM), deterministic, and implement `Engine` from `src/lab/types.ts`.
`Snapshot.parts[id].values` keys are listed per model. `status` is `ok | warn | fault`.
Events: `warn`/`limit` when a rating is exceeded (readout turns red, tutor may comment);
`fault` halts the run (`Snapshot.fault = true`; `step()` becomes a no-op until `reset()` or an `apply()` that removes the cause... see each engine).

## Electronics (`src/engines/electronics.ts`)
Modified nodal analysis, Newton iteration for nonlinear parts, backward-Euler for C and L.
Pins by model: resistor/capacitor/inductor/switch/bulb `a,b` · electrolytic `+,-` · led/diode/zener `A,K` ·
battery/dc-source/function-gen `+,-` · potentiometer `a,w,b` · ground `g`.
Connections (kind `wire`) join pins. Parts whose type is an instrument (`multimeter, ammeter, voltmeter, oscilloscope, logic-probe`)
are **excluded from the netlist** (ideal, non-loading); connections that touch an instrument part are ignored by the solver.
Ground: a `ground` part; if none, the `-` pin of the first battery/dc-source is ground.

| type | params (default) | snapshot values | faults / warnings |
|---|---|---|---|
| resistor | resistance (1000), ratedPowerW (0.25) | v, i (a->b), p, limitRatio = p/rated | warn >rated, fault >2x rated |
| capacitor, electrolytic | capacitance (1e-6), maxVoltage (50), esr (0.01); electrolytic is polarised | v (+ to -), i, q, energy, limitRatio = |v|/max | warn >max; fault >1.2x max or electrolytic reverse > 1 V |
| inductor | inductance (1e-3), ratedCurrentA (1), dcr (0.1) | v, i, energy, limitRatio | warn > rated, fault >2x |
| led | forwardVoltage (2.0 at ratedCurrentA), ratedCurrentA (0.02), burnFactor (3), color ("red") | v, i (A->K), p, lit (0..1.5 = i/rated, 0 if reverse), limitRatio = i/rated | warn >rated, fault when i > burnFactor*rated ("LED burned out") |
| diode | forwardVoltage (0.7), ratedCurrentA (1), maxReverseVoltage (100) | v, i, p, limitRatio | warn / fault as led (factor 3); fault on reverse breakdown |
| zener | zenerVoltage (5.1), ratedPowerW (0.5), forwardVoltage (0.7) | v, i, p, limitRatio | warn >rated, fault >2x |
| battery, dc-source | voltage (9), internalResistance (0.1), maxCurrentA (5) | v (terminal), i (out of +), p, limitRatio = |i|/max | warn >max, fault >2x max ("short circuit") |
| switch | closed (false), onResistance (0.01) | closed, i | none |
| potentiometer | resistance (10000), wiper (0.5, 0..1 from a to b), ratedPowerW (0.5) | v_aw, v_wb, i_aw, i_wb, p, limitRatio | like resistor |
| ground | - | - | - |
| function-gen | waveform ("sine"|"square"|"triangle"|"dc"), amplitude (5), frequency (1000), offset (0), outputResistance (50) | v, i, p | none |
| bulb | resistance (hot, 100), ratedPowerW (1) | v, i, p, lit (0..1.5 = p/rated), limitRatio | warn >rated, fault >2x ("bulb blown") |

`globals`: supplyV (sum of source EMFs), totalCurrentA (sum of source |i|), totalPowerW (sum of |p| delivered by sources), maxLimitRatio (max limitRatio over parts).
`nodes`: potentials keyed by `"partId.pin"`.
`readings`: `voltage` a->b (V), `current` through `part` (A, a->b / A->K / + out), `resistance` a<->b measured with sources zeroed.
Notes (`Snapshot.notes`): "No ground reference", "Floating pin on R1.b", "Circuit has no source" etc. (used by the tutor's "Check my circuit").
Time: `step(dt)` substeps at <= 1 ms (adaptive smaller if a function-gen frequency is high). DC circuits solve instantly on init/apply and each step.
Faults persist (the failed part stays failed) until `reset()`.

## Structural (`src/engines/structural.ts`)
2D frame/truss, direct stiffness method. Plane is x (right), y (up); `part.pos = [x_mm, y_mm, 0]`; lengths in metres = distance/1000.
Parts: `joint` (pin `j`), `support` (pin `base`), `load` (pin `base`). Support and load attach to a joint with a connection of kind `mate`
(`a`: support/load pin `base`, `b`: joint pin `j`; either order). Members are connections of kind `member` between two joints' pin `j`.

| type | params | notes |
|---|---|---|
| joint | - | node. DOF: ux, uy, rz. Nodes with only truss members get rz fixed internally |
| support | kind ("pin" \| "roller-x" \| "roller-y" \| "fixed"), settlementY (0) | pin: fix ux,uy. roller-x: rolls along x (fix uy). roller-y: rolls along y (fix ux). fixed: ux,uy,rz |
| load | fx (0), fy (-1000), mz (0) | N, N, N*m at the joint (+x right, +y up). Several loads on one joint add |
| member (connection params) | A (1e-3 m^2), E (200e9 Pa), I (8.33e-8 m^4), yield (250e6 Pa), pinned (true = truss element, false = beam element), w (0, N/m uniform load, positive downward, beams only), section ("round"\|"rect"), depth (m, for bending stress; default sqrt(12 I/A)) | length from joint positions |
| strain-gauge, load-cell, displacement-probe | target (connection id or joint id) | instruments: ignored by the solver |

Snapshot: joint values `ux, uy, u (m), rx, ry (N, support reactions, 0 if free)`; member (in `connections`) values `force (N, +tension), stress (Pa), strain, utilization = |stress|/yield (beams: max fibre stress), buckling = |compression|/Pcr (0 if tension), length, shear, moment`.
Status: warn utilization > 0.8 or buckling > 0.8; fault utilization >= 1 ("Member yielded") or buckling >= 1 ("Member buckled"). Faults are reported as `fault` events but the elastic solution is still produced (structures keep showing results; `Snapshot.fault` = true).
`globals`: maxStressMPa, maxUtilization, maxDeflectionMm, determinacy (m + r - 2j for pure trusses; else NaN), stable (1/0), totalLoadN.
`notes`: "Structure is a mechanism (unstable)", "Joint J3 is not connected", "No supports", "No loads".
Static: `step(dt)` only advances `t`; solution is recomputed on init/apply. Probes: `force`, `stress`, `displacement`, `reaction`.

## Mechanical (`src/engines/mechanical.ts`)
Drivetrain solver plus small dynamics. Plane x,y; shafts along z; `part.pos = [x_mm, y_mm, 0]`.
Connections: `mate` between two `gear` pins `mesh` (meshed pair), `shaft` between any two `shaft` pins (rigidly coupled, same speed/direction), `belt` between two `pulley` pins `belt`.
Pins: motor `shaft`; gear `shaft, mesh`; shaft `a, b`; pulley `shaft, belt`; flywheel/load-torque/bearing/crank-slider/spring-mass `shaft` (spring-mass `anchor`).

| type | params (default) | snapshot values |
|---|---|---|
| motor | speedRpm (1500, no-load), stallTorque (2 N*m), enabled (true), reverse (false) | rpm, torque, power, angle (rad, cumulative), loadRatio = torque/stallTorque |
| gear | teeth (20), module (1.5 mm), faceWidth (10 mm), maxTorque (N*m; default module^2 * faceWidth * 0.02 * ... use 0.0005*module^2*faceWidth*teeth/10), inertia (1e-5) | rpm (signed, + = ccw), torque, angle, loadRatio = |torque|/maxTorque, pitchRadius (m) |
| shaft | maxTorque (50 N*m), inertia (1e-5) | rpm, torque, loadRatio |
| pulley | diameter (60 mm), inertia (1e-5) | rpm, torque, angle |
| flywheel | inertia (0.01 kg*m^2) | rpm, angle, energy (J) |
| load-torque | torque (0.5 N*m), viscous (0 N*m*s/rad) | rpm, torque, power |
| bearing | frictionTorque (0.01 N*m) | rpm, torque (loss) |
| crank-slider | crankRadius (20 mm), rodLength (80 mm) | angle, position (m, slider x), stroke (m) |
| spring-mass | mass (1 kg), stiffness (100 N/m), damping (0.5 N*s/m), x0 (0.05 m), pins `anchor` free | x, v, energy, period |
| tachometer, torque-meter, force-gauge | target (part id) | instruments: ignored by the solver; use probes `rpm`, `torque`, `position` |

Meshed pairs: speed ratio = -z1/z2 (external mesh reverses direction), torque ratio inverse, 98% efficiency per mesh (belt 96%).
Mesh geometry checks (from `pos`): centre distance d vs ideal (z1+z2)*module/2: |d-ideal|/ideal < 0.04 ok; d < 0.96 ideal -> fault "Teeth jam: gears too close" ; d > 1.04 ideal -> warn "Gears not engaging", no power transmitted across that mesh. Different modules -> fault "Teeth jam: module mismatch".
Motor speed under load: rpm = speedRpm * (1 - torque/stallTorque) (clamped >= 0); torque found by solving the reflected load (loads, bearings, flywheel acceleration ignored at steady state; spin-up uses inertia with a first-order approach).
Overload: any gear/shaft |torque| > maxTorque -> warn at 80%, fault "Shaft/Gear overloaded" at 100%; motor torque >= stallTorque -> fault "Motor stalled".
`globals`: inputRpm, outputRpm (rpm of the last driven body: highest-depth part), ratio (input/output), efficiency, motorPowerW, outputPowerW.
`notes`: "No motor", "Gear G2 is not connected to anything", "Two motors fight each other".
Dynamics: spin-up first order with time constant from total reflected inertia; angles integrate each step. spring-mass integrates with semi-implicit Euler at <=1 ms substeps. crank-slider uses crank angle of the body its shaft pin is connected to.

## Placing parts from a spec
`part.params` initial = `spec.model` minus `type`. `Part.type = spec.model.type`. `Part.spec = spec.id`.
Editable ranges come from `spec.editable`.
