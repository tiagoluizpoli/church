export interface PrototypeOption {
  key: string;
  name: string;
}

export interface PrototypeSwitcherProps {
  variants: PrototypeOption[];
  states?: PrototypeOption[];
}
