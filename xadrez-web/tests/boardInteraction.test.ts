import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChessController } from '../src/chess/chessController';
import type { Square } from '../src/chess/types';
import { BoardInteraction } from '../src/ui/boardInteraction';
import { BoardRenderer } from '../src/ui/boardRenderer';

function mockBoardRect(boardEl: HTMLElement): void {
  vi.spyOn(boardEl, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    right: 400,
    bottom: 400,
    width: 400,
    height: 400,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
}

function centerOf(square: Square, flipped = false): { x: number; y: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = 8 - parseInt(square[1] ?? '1', 10);
  const colIdx = flipped ? 7 - file : file;
  const rowIdx = flipped ? 7 - rank : rank;
  return { x: colIdx * 50 + 25, y: rowIdx * 50 + 25 };
}

function createPointer(
  type: string,
  coords: { x: number; y: number },
  pointerId = 1,
  pointerType = 'mouse',
): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId,
    pointerType,
    button: 0,
    clientX: coords.x,
    clientY: coords.y,
  });
}

describe('BoardInteraction — Drag-and-drop e clique', () => {
  let boardEl: HTMLDivElement;
  let ctrl: ChessController;
  let renderer: BoardRenderer;
  let selected: Square | null;
  let onAttemptMove: ReturnType<typeof vi.fn>;
  let interaction: BoardInteraction;

  beforeEach(() => {
    document.body.innerHTML = '';
    boardEl = document.createElement('div');
    boardEl.id = 'board';
    document.body.appendChild(boardEl);
    mockBoardRect(boardEl);

    ctrl = new ChessController();
    renderer = new BoardRenderer(boardEl);
    selected = null;
    onAttemptMove = vi.fn((from: Square, to: Square) => {
      ctrl.makeMove(from, to);
      selected = null;
    });

    const sync = (): void => {
      renderer.render({
        fen: ctrl.getFen(),
        flipped: false,
        selected,
        focusedSquare: 'e2',
        legalMoves: selected ? ctrl.getLegalMovesFrom(selected) : [],
        lastMove: null,
        hintMove: null,
        dragTarget: null,
        dragSource: null,
        inCheckKing: null,
        pieceStyle: 'classic',
        showLegalMoves: true,
        highlightLastMove: true,
        showCoords: true,
        animations: false,
      });
    };

    interaction = new BoardInteraction(boardEl, renderer, {
      canInteract: () => true,
      isFlipped: () => false,
      getTurn: () => ctrl.getTurn(),
      getPieceAt: (sq) => {
        const m = ctrl.getBoardMatrix();
        const r = 8 - parseInt(sq[1] ?? '1', 10);
        const c = sq.charCodeAt(0) - 97;
        return m[r]?.[c] ?? null;
      },
      getPieceStyle: () => 'classic',
      getSelected: () => selected,
      isLegalTarget: (f, t) => ctrl.findLegalMove(f, t) !== null,
      onSelect: (sq) => {
        selected = sq;
        sync();
      },
      onAttemptMove: (f, t, viaDrag) => {
        onAttemptMove(f, t, viaDrag);
        sync();
      },
      onDragStateChange: () => {},
      onFocusChange: () => {},
    });

    sync();
  });

  it('executa movimento via drag-and-drop e remove o drag-ghost após soltar', () => {
    const start = centerOf('e2');
    const end = centerOf('e4');

    boardEl.dispatchEvent(createPointer('pointerdown', start, 1));
    boardEl.dispatchEvent(createPointer('pointermove', { x: start.x, y: start.y - 20 }, 1));
    expect(document.getElementById('drag-ghost')).not.toBeNull();

    boardEl.dispatchEvent(createPointer('pointermove', end, 1));
    boardEl.dispatchEvent(createPointer('pointerup', end, 1));

    expect(document.getElementById('drag-ghost')).toBeNull();
    expect(onAttemptMove).toHaveBeenCalledWith('e2', 'e4', true);
    expect(ctrl.getHistory()[0]?.san).toBe('e4');
  });

  it('executa movimento por clique na peça e clique no destino', () => {
    const from = centerOf('d2');
    const to = centerOf('d4');

    boardEl.dispatchEvent(createPointer('pointerdown', from, 1));
    boardEl.dispatchEvent(createPointer('pointerup', from, 1));
    expect(selected).toBe('d2');

    boardEl.dispatchEvent(createPointer('pointerdown', to, 2));
    boardEl.dispatchEvent(createPointer('pointerup', to, 2));
    expect(onAttemptMove).toHaveBeenCalledWith('d2', 'd4', false);
    expect(ctrl.getHistory()[0]?.san).toBe('d4');
  });

  it('ignora segundo toque simultâneo (proteção multi-toque) e limpa ghost no cancelamento', () => {
    const e2 = centerOf('e2');
    const a2 = centerOf('a2');

    boardEl.dispatchEvent(createPointer('pointerdown', e2, 1));
    boardEl.dispatchEvent(createPointer('pointermove', { x: e2.x, y: e2.y - 30 }, 1));
    expect(document.getElementById('drag-ghost')).not.toBeNull();

    // Segundo dedo tenta iniciar outro arraste
    boardEl.dispatchEvent(createPointer('pointerdown', a2, 2));
    boardEl.dispatchEvent(createPointer('pointercancel', e2, 1));

    expect(document.getElementById('drag-ghost')).toBeNull();
    expect(onAttemptMove).not.toHaveBeenCalled();
    interaction.destroy();
  });

  it('mapeia coordenadas corretamente quando o tabuleiro está invertido (flipped)', () => {
    const pt = centerOf('e2', true);
    expect(renderer.getSquareFromPoint(pt.x, pt.y, true)).toBe('e2');
  });

  it('alinha soltura touch diretamente com a posição do dedo', () => {
    const start = centerOf('e2');
    const target = centerOf('e4');

    boardEl.dispatchEvent(createPointer('pointerdown', start, 1, 'touch'));
    boardEl.dispatchEvent(createPointer('pointermove', target, 1, 'touch'));
    boardEl.dispatchEvent(createPointer('pointerup', target, 1, 'touch'));

    expect(document.getElementById('drag-ghost')).toBeNull();
    expect(onAttemptMove).toHaveBeenCalledWith('e2', 'e4', true);
    expect(ctrl.getHistory()[0]?.san).toBe('e4');
  });

  it('desmarca a peça ao tocar novamente na mesma casa sem arrastar', () => {
    const e2 = centerOf('e2');

    boardEl.dispatchEvent(createPointer('pointerdown', e2, 1, 'touch'));
    boardEl.dispatchEvent(createPointer('pointerup', e2, 1, 'touch'));
    expect(selected).toBe('e2');

    boardEl.dispatchEvent(createPointer('pointerdown', e2, 2, 'touch'));
    boardEl.dispatchEvent(createPointer('pointerup', e2, 2, 'touch'));
    expect(selected).toBeNull();
  });

  function setupCastleBoard(
    fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
    flipped = false,
  ): {
    cBoard: HTMLDivElement;
    cCtrl: ChessController;
    cMove: ReturnType<typeof vi.fn>;
    getSelected: () => Square | null;
    cleanup: () => void;
  } {
    interaction.destroy();
    document.body.innerHTML = '';
    const cBoard = document.createElement('div');
    cBoard.id = 'board';
    document.body.appendChild(cBoard);
    mockBoardRect(cBoard);

    const cCtrl = new ChessController(fen);
    const cRenderer = new BoardRenderer(cBoard);
    let cSelected: Square | null = null;
    const cMove = vi.fn((from: Square, to: Square, _viaDrag?: boolean) => {
      void _viaDrag;
      cCtrl.makeMove(from, to);
      cSelected = null;
    });

    const cSync = (): void => {
      cRenderer.render({
        fen: cCtrl.getFen(),
        flipped,
        selected: cSelected,
        focusedSquare: 'e1',
        legalMoves: cSelected ? cCtrl.getLegalMovesFrom(cSelected) : [],
        lastMove: null,
        hintMove: null,
        dragTarget: null,
        dragSource: null,
        inCheckKing: null,
        pieceStyle: 'classic',
        showLegalMoves: true,
        highlightLastMove: true,
        showCoords: true,
        animations: false,
      });
    };

    const cInteraction = new BoardInteraction(cBoard, cRenderer, {
      canInteract: () => true,
      isFlipped: () => flipped,
      getTurn: () => cCtrl.getTurn(),
      getPieceAt: (sq) => {
        const m = cCtrl.getBoardMatrix();
        const r = 8 - parseInt(sq[1] ?? '1', 10);
        const c = sq.charCodeAt(0) - 97;
        return m[r]?.[c] ?? null;
      },
      getPieceStyle: () => 'classic',
      getSelected: () => cSelected,
      isLegalTarget: (f, t) => cCtrl.findLegalMove(f, t) !== null,
      onSelect: (sq) => {
        cSelected = sq;
        cSync();
      },
      onAttemptMove: (f, t, viaDrag) => {
        cMove(f, t, viaDrag);
        cSync();
      },
      onDragStateChange: () => {},
      onFocusChange: () => {},
    });

    cSync();
    return {
      cBoard,
      cCtrl,
      cMove,
      getSelected: () => cSelected,
      cleanup: () => cInteraction.destroy(),
    };
  }

  it('executa roque pequeno e grande via arraste horizontal touch na primeira fileira', () => {
    const short = setupCastleBoard();
    const e1 = centerOf('e1');
    const g1 = centerOf('g1');
    short.cBoard.dispatchEvent(createPointer('pointerdown', e1, 1, 'touch'));
    short.cBoard.dispatchEvent(createPointer('pointermove', g1, 1, 'touch'));
    short.cBoard.dispatchEvent(createPointer('pointerup', g1, 1, 'touch'));
    expect(short.cMove).toHaveBeenCalledWith('e1', 'g1', true);
    expect(short.cCtrl.getHistory()[0]?.san).toBe('O-O');
    short.cleanup();

    const long = setupCastleBoard();
    const c1 = centerOf('c1');
    long.cBoard.dispatchEvent(createPointer('pointerdown', e1, 2, 'touch'));
    long.cBoard.dispatchEvent(createPointer('pointermove', c1, 2, 'touch'));
    long.cBoard.dispatchEvent(createPointer('pointerup', c1, 2, 'touch'));
    expect(long.cMove).toHaveBeenCalledWith('e1', 'c1', true);
    expect(long.cCtrl.getHistory()[0]?.san).toBe('O-O-O');
    long.cleanup();
  });

  it('executa roque pequeno e grande arrastando o rei sobre a própria torre no touch', () => {
    const short = setupCastleBoard();
    const e1 = centerOf('e1');
    const h1 = centerOf('h1');
    short.cBoard.dispatchEvent(createPointer('pointerdown', e1, 1, 'touch'));
    short.cBoard.dispatchEvent(createPointer('pointermove', h1, 1, 'touch'));
    short.cBoard.dispatchEvent(createPointer('pointerup', h1, 1, 'touch'));
    expect(short.cMove).toHaveBeenCalledWith('e1', 'h1', true);
    expect(short.cCtrl.getHistory()[0]?.san).toBe('O-O');
    short.cleanup();

    const long = setupCastleBoard();
    const a1 = centerOf('a1');
    long.cBoard.dispatchEvent(createPointer('pointerdown', e1, 2, 'touch'));
    long.cBoard.dispatchEvent(createPointer('pointermove', a1, 2, 'touch'));
    long.cBoard.dispatchEvent(createPointer('pointerup', a1, 2, 'touch'));
    expect(long.cMove).toHaveBeenCalledWith('e1', 'a1', true);
    expect(long.cCtrl.getHistory()[0]?.san).toBe('O-O-O');
    long.cleanup();
  });

  it('tolera leve deslize para fora da borda inferior no touch e cancela se sair muito longe', () => {
    const slight = setupCastleBoard();
    const e1 = centerOf('e1');
    const g1 = centerOf('g1');
    const slightSlip = { x: g1.x, y: 408 };
    slight.cBoard.dispatchEvent(createPointer('pointerdown', e1, 1, 'touch'));
    slight.cBoard.dispatchEvent(createPointer('pointermove', slightSlip, 1, 'touch'));
    slight.cBoard.dispatchEvent(createPointer('pointerup', slightSlip, 1, 'touch'));
    expect(slight.cMove).toHaveBeenCalledWith('e1', 'g1', true);
    expect(slight.cCtrl.getHistory()[0]?.san).toBe('O-O');
    slight.cleanup();

    const far = setupCastleBoard();
    const farOff = { x: g1.x, y: 460 };
    far.cBoard.dispatchEvent(createPointer('pointerdown', e1, 2, 'touch'));
    far.cBoard.dispatchEvent(createPointer('pointermove', farOff, 2, 'touch'));
    far.cBoard.dispatchEvent(createPointer('pointerup', farOff, 2, 'touch'));
    expect(far.cMove).not.toHaveBeenCalled();
    expect(far.cCtrl.getHistory()).toHaveLength(0);
    far.cleanup();
  });

  it('mantém seleção no touch com pequena trepidação (7px) e faz roque tocando em g1 ou h1', () => {
    const viaG1 = setupCastleBoard();
    const e1 = centerOf('e1');
    const g1 = centerOf('g1');
    viaG1.cBoard.dispatchEvent(createPointer('pointerdown', e1, 1, 'touch'));
    viaG1.cBoard.dispatchEvent(createPointer('pointermove', { x: e1.x, y: e1.y - 7 }, 1, 'touch'));
    viaG1.cBoard.dispatchEvent(createPointer('pointerup', { x: e1.x, y: e1.y - 7 }, 1, 'touch'));
    expect(document.getElementById('drag-ghost')).toBeNull();
    expect(viaG1.getSelected()).toBe('e1');
    expect(viaG1.cMove).not.toHaveBeenCalled();

    viaG1.cBoard.dispatchEvent(createPointer('pointerdown', g1, 2, 'touch'));
    viaG1.cBoard.dispatchEvent(createPointer('pointerup', g1, 2, 'touch'));
    expect(viaG1.cMove).toHaveBeenCalledWith('e1', 'g1', false);
    expect(viaG1.cCtrl.getHistory()[0]?.san).toBe('O-O');
    viaG1.cleanup();

    const viaH1 = setupCastleBoard();
    const h1 = centerOf('h1');
    viaH1.cBoard.dispatchEvent(createPointer('pointerdown', e1, 3, 'touch'));
    viaH1.cBoard.dispatchEvent(createPointer('pointerup', e1, 3, 'touch'));
    expect(viaH1.getSelected()).toBe('e1');

    viaH1.cBoard.dispatchEvent(createPointer('pointerdown', h1, 4, 'touch'));
    viaH1.cBoard.dispatchEvent(createPointer('pointerup', h1, 4, 'touch'));
    expect(viaH1.cMove).toHaveBeenCalledWith('e1', 'h1', false);
    expect(viaH1.cCtrl.getHistory()[0]?.san).toBe('O-O');
    viaH1.cleanup();
  });

  it('executa roque das pretas via arraste horizontal touch invertido (flipped) e normal', () => {
    const blackFen = 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1';

    const flippedGame = setupCastleBoard(blackFen, true);
    const e8Flipped = centerOf('e8', true);
    const g8Flipped = centerOf('g8', true);
    flippedGame.cBoard.dispatchEvent(createPointer('pointerdown', e8Flipped, 1, 'touch'));
    flippedGame.cBoard.dispatchEvent(createPointer('pointermove', g8Flipped, 1, 'touch'));
    flippedGame.cBoard.dispatchEvent(createPointer('pointerup', g8Flipped, 1, 'touch'));
    expect(flippedGame.cMove).toHaveBeenCalledWith('e8', 'g8', true);
    expect(flippedGame.cCtrl.getHistory()[0]?.san).toBe('O-O');
    flippedGame.cleanup();

    const normalGame = setupCastleBoard(blackFen, false);
    const e8Normal = centerOf('e8', false);
    const g8Normal = centerOf('g8', false);
    normalGame.cBoard.dispatchEvent(createPointer('pointerdown', e8Normal, 2, 'touch'));
    normalGame.cBoard.dispatchEvent(createPointer('pointermove', g8Normal, 2, 'touch'));
    normalGame.cBoard.dispatchEvent(createPointer('pointerup', g8Normal, 2, 'touch'));
    expect(normalGame.cMove).toHaveBeenCalledWith('e8', 'g8', true);
    expect(normalGame.cCtrl.getHistory()[0]?.san).toBe('O-O');
    normalGame.cleanup();
  });

  it('exibe indicador .castle-ring nas torres h1 e a1 ao selecionar e1 com roque legal', () => {
    const game = setupCastleBoard();
    const e1 = centerOf('e1');
    game.cBoard.dispatchEvent(createPointer('pointerdown', e1, 1, 'touch'));
    game.cBoard.dispatchEvent(createPointer('pointerup', e1, 1, 'touch'));

    const h1Ind = game.cBoard.querySelector('.square[data-square="h1"] .castle-ring');
    const a1Ind = game.cBoard.querySelector('.square[data-square="a1"] .castle-ring');
    expect(h1Ind).not.toBeNull();
    expect(a1Ind).not.toBeNull();
    expect(game.cBoard.querySelector('.square[data-square="h1"]')?.getAttribute('aria-label')).toContain('roque possível');
    expect(game.cBoard.querySelector('.square[data-square="a1"]')?.getAttribute('aria-label')).toContain('roque possível');
    game.cleanup();
  });
});
