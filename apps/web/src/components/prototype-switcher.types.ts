export interface PrototypeOption {
  key: string;
  name: string;
}

export interface PrototypeExtraSelect {
  param: string;
  options: PrototypeOption[];
}

export interface PrototypeSwitcherProps {
  variants: PrototypeOption[];
  states?: PrototypeOption[];
  extras?: PrototypeExtraSelect[];
}
