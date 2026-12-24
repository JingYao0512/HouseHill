import { createContext, useContext } from 'react';
import { navigate } from './useHashRoute';

export type ReportSource = { article?: string; version?: string; query?: string };
export const ReportContext = createContext<(source: ReportSource) => void>(() => navigate('issue-create'));
export const useReport = () => useContext(ReportContext);
