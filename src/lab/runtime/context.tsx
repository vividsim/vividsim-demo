"use client";
import { createContext, useContext } from "react";
import type { ProbeRequest } from "../types";

export interface Runtime { play(): void; pause(): void; stop(): void; step(): void; probe(requests: ProbeRequest[]): Promise<Record<string, number>> }
const noop = async () => ({});
export const RuntimeContext = createContext<Runtime>({ play() {}, pause() {}, stop() {}, step() {}, probe: noop });
export const useRuntime = () => useContext(RuntimeContext);
