import type { StudioInstruments } from '../workspace/instruments.ts';
export type Domain = 'ct' | 'dt';
export type Generator =
  | 'sine'
  | 'cosine'
  | 'exponential'
  | 'impulse'
  | 'step'
  | 'ramp'
  | 'rectangle'
  | 'triangle'
  | 'gaussian'
  | 'chirp'
  | 'quadChirp'
  | 'piecewise'
  | 'sequence'
  | 'constant'
  | 'parabolic'
  | 'signum'
  | 'sinc'
  | 'pulseTrain'
  | 'uniformNoise'
  | 'gaussianNoise'
  | 'squareWave'
  | 'sawtooth'
  | 'triangleWave'
  | 'dampedSine'
  | 'twoTone'
  | 'wavePacket'
  | 'hann'
  | 'hamming';
export type UnaryOp =
  | 'gain'
  | 'offset'
  | 'shift'
  | 'reverse'
  | 'scale'
  | 'expand'
  | 'even'
  | 'odd'
  | 'derivative'
  | 'difference'
  | 'integral'
  | 'accumulate'
  | 'periodize';
export type BinaryOp = 'add' | 'subtract' | 'multiply' | 'convolve';
export type Segment = { start: number; end: number; slope: number; intercept: number };
export type Params = { [key: string]: number | number[] | Segment[] };
export type Source = { kind: 'source'; generator: Generator; params: Params };
export type OperationWindow = { min: number; max: number; cells: number };
export type Unary = {
  kind: 'unary';
  op: UnaryOp;
  input: string;
  value: number;
  origin?: number;
  window?: OperationWindow;
};
export type Binary = {
  kind: 'binary';
  op: BinaryOp;
  left: string;
  right: string;
  window?: OperationWindow;
};
export type SignalNode = {
  id: string;
  name: string;
  symbol: string;
  color: string;
  domain: Domain;
  visible: boolean;
  expression: Source | Unary | Binary;
};
export type Viewport = { xMin: number; xMax: number; yMin: number; yMax: number; samples?: number };
export type Experiment = {
  version: 1;
  instruments?: StudioInstruments;
  title: string;
  nodes: SignalNode[];
  selected: string | null;
  domain: Domain;
  view: Viewport;
};
export type Point = { x: number; y: number };
export type ParamSpec = {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
};
