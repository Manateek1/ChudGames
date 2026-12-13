import { advancePosition, travelPerInput } from './movement';
import type { PlayerSnapshot } from './protocol';

export interface PendingInput {
  seq: number;
  steering: boolean;
  move: { x: number; z: number };
  yaw: number;
  sprint: boolean;
}

export class LocalPlayerPredictor {
  private pendingInputs: PendingInput[] = [];
  private sequence = 0;

  recordInput(input: Omit<PendingInput, 'seq'>): number {
    const seq = ++this.sequence;
    this.pendingInputs.push({ ...input, seq });
    if (this.pendingInputs.length > 60) {
      this.pendingInputs.shift();
    }
    return seq;
  }

  /** Replay only inputs sent after the acknowledged position in this phase. */
  reconcile(snapshot: Pick<PlayerSnapshot, 'lastInputSeq' | 'position' | 'spawnState'>) {
    const seq = snapshot.lastInputSeq;
    if (seq === undefined) return snapshot.position;
    this.pendingInputs = this.pendingInputs.filter(input => input.seq > seq);
    const predicted: [number, number, number] = [...snapshot.position];
    const steering = snapshot.spawnState !== 'grounded';
    for (const input of this.pendingInputs) {
      if (input.steering === steering) {
        advancePosition(predicted, input.move, input.yaw, travelPerInput(input.sprint, steering));
      }
    }
    return predicted;
  }
}
