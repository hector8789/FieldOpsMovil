import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom no mide elementos ni abre diálogos.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
HTMLDialogElement.prototype.close = function close() { this.open = false; this.dispatchEvent(new Event('close')); };

afterEach(cleanup);
