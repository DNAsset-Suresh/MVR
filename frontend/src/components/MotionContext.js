import { createContext, useContext } from 'react';

export const MotionContext = createContext({ enabled: false });
export const usePremiumMotion = () => useContext(MotionContext);

