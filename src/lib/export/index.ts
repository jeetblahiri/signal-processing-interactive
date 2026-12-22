import type { Experiment } from '../signal-engine/types.ts';
import { openChallenge } from '../workspace/challenge.ts';
import { latexProgram } from './latex.ts';
import { matlabProgram } from './matlab.ts';
import { analysisPlan } from './plan.ts';
import { pythonProgram } from './python.ts';

/** The same computation as a runnable script in two languages and as LaTeX. */
export type Programs = { python: string; matlab: string; latex: string };
export type Language = keyof Programs;
export const languages: { id: Language; label: string; file: string; type: string }[] = [
  { id: 'python', label: 'Python', file: '.py', type: 'text/x-python' },
  { id: 'matlab', label: 'MATLAB', file: '.m', type: 'text/x-matlab' },
  { id: 'latex', label: 'LaTeX', file: '.tex', type: 'application/x-tex' },
];

/** Code for one Studio signal and the analysis on screen: waveform, spectrum or spectrogram. */
export function studioPrograms(exp: Experiment, id: string): Programs {
  if (openChallenge(exp)) throw new Error('Submit a prediction to see the code for this signal.');
  const plan = analysisPlan(exp, id);
  return {
    python: pythonProgram(exp.nodes, id, exp.title, plan),
    matlab: matlabProgram(exp.nodes, id, exp.title, plan),
    latex: latexProgram(exp.nodes, id, exp.title, plan),
  };
}

/** A file name MATLAB accepts too: letters, digits and underscores, starting with a letter. */
export function programFile(title: string, language: Language): string {
  const base = title
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^[^A-Za-z]+|_+$/g, '')
    .slice(0, 50)
    .toLowerCase();
  return (base || 'phaseform_signal') + languages.find((l) => l.id === language)!.file;
}

export { equationPrograms, systemPrograms } from './systems.ts';
