import type { VectorDocument } from './types';

export interface HistoryState {
  past: VectorDocument[];
  present: VectorDocument | null;
  future: VectorDocument[];
}

export type HistoryAction =
  | { type: 'LOAD_DOC'; doc: VectorDocument }
  | { type: 'COMMIT_DOC'; doc: VectorDocument }
  | { type: 'COMMIT_UPDATER'; updater: (current: VectorDocument) => VectorDocument }
  | { type: 'BEGIN_DRAG' }
  | { type: 'LIVE_UPDATE'; doc: VectorDocument }
  | { type: 'UNDO' }
  | { type: 'REDO' };

const MAX_HISTORY = 40;

export const INITIAL_HISTORY_STATE: HistoryState = {
  past: [],
  present: null,
  future: [],
};

export function historyReducer(
  state: HistoryState,
  action: HistoryAction
): HistoryState {
  switch (action.type) {
    case 'LOAD_DOC':
      return {
        past: [],
        present: action.doc,
        future: [],
      };

    case 'COMMIT_DOC': {
      if (!state.present) {
        return { past: [], present: action.doc, future: [] };
      }
      if (action.doc === state.present) return state;
      return {
        past: [...state.past.slice(-(MAX_HISTORY - 1)), state.present],
        present: action.doc,
        future: [],
      };
    }

    case 'COMMIT_UPDATER': {
      if (!state.present) return state;
      const next = action.updater(state.present);
      if (next === state.present) return state;
      return {
        past: [...state.past.slice(-(MAX_HISTORY - 1)), state.present],
        present: next,
        future: [],
      };
    }

    case 'BEGIN_DRAG': {
      if (!state.present) return state;
      return {
        past: [...state.past.slice(-(MAX_HISTORY - 1)), state.present],
        present: state.present,
        future: [],
      };
    }

    case 'LIVE_UPDATE':
      return {
        ...state,
        present: action.doc,
      };

    case 'UNDO': {
      if (state.past.length === 0 || !state.present) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future.slice(0, MAX_HISTORY - 1)],
      };
    }

    case 'REDO': {
      if (state.future.length === 0 || !state.present) return state;
      const next = state.future[0];
      return {
        past: [...state.past.slice(-(MAX_HISTORY - 1)), state.present],
        present: next,
        future: state.future.slice(1),
      };
    }

    default:
      return state;
  }
}
