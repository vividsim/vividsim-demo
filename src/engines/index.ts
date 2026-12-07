import type { Engine, LabType } from "@/lab/types";
import { ElectronicsEngine } from "./electronics";
import { StructuralEngine } from "./structural";
import { MechanicalEngine } from "./mechanical";

export function createEngine(labType: LabType): Engine {
  switch (labType) {
    case "electronics": return new ElectronicsEngine();
    case "structural": return new StructuralEngine();
    case "mechanical": return new MechanicalEngine();
  }
}
