import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import type { RecoveredPhoto } from '../services/photos';

export type RootStackParamList = {
  Login: undefined;
  Orders: undefined;
  NewRequest: undefined;
  OrderDetail: { orderId: string; recovered?: RecoveredPhoto };
};

export type ScreenProps<Name extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  Name
>;
