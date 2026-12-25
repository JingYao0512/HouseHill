import { useSyncExternalStore } from 'react';
import { auth, onNicknameChange } from '../api';

/** 自己的暱稱（空字串＝沒有設定）；改名後，用到的畫面會跟著更新 */
export const useNickname = () => useSyncExternalStore(onNicknameChange, auth.getNickname);
