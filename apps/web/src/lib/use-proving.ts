"use client";

import { useEffect, useState } from "react";
import { onProving } from "./prover";

/** True while a zero-knowledge proof is being generated in the proving worker. */
export function useProving(): boolean {
  const [running, setRunning] = useState(0);
  useEffect(() => onProving(setRunning), []);
  return running > 0;
}
