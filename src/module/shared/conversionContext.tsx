import { createContext } from 'preact';
import { useContext } from 'preact/hooks';

export interface ModalConversionCoordinator {
  setIsConverting: (converting: boolean) => void;
  registerCloseGuard: (handler: (() => void) | null) => void;
  closeModal: () => void;
}

export const ModalConversionContext =
  createContext<ModalConversionCoordinator | null>(null);

export function useModalConversionCoordinator(): ModalConversionCoordinator | null {
  return useContext(ModalConversionContext);
}
