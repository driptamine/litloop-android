import { createContext, useContext } from 'react';

// Edge-to-edge screen backgrounds fill the status-bar area; only controls need an inset.
export const ScreenTopInset = createContext(0);
export const useScreenTopInset = () => useContext(ScreenTopInset);
