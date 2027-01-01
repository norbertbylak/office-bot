import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

const Motion = createContext<boolean | undefined>(undefined);

export function MotionProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    const update = (reduced: boolean) => {
      if (active) {
        setEnabled(!reduced);
      }
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(update);
    const listener = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      update,
    );

    return () => {
      active = false;
      listener.remove();
    };
  }, []);

  return <Motion.Provider value={enabled}>{children}</Motion.Provider>;
}

interface TransitionProps {
  children: ReactNode;
  visible?: boolean;
  style?: StyleProp<ViewStyle>;
  axis?: "vertical" | "horizontal";
}

export function Transition(props: TransitionProps) {
  return useContext(Motion) !== undefined ? (
    <Entrance {...props} />
  ) : (
    <View style={props.style}>{props.children}</View>
  );
}

function Entrance({ children, visible = true, style, axis }: TransitionProps) {
  const enabled = useContext(Motion);
  const [progress] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!visible || !enabled) {
      progress.setValue(1);

      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 210,
      easing: Easing.out((t) => Easing.cubic(t)),
      useNativeDriver: true,
    });
    animation.start();

    return () => animation.stop();
  }, [visible, progress, enabled]);
  const shift = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [axis === "horizontal" ? 18 : 8, 0],
  });

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform:
            axis === "horizontal"
              ? [{ translateX: shift }]
              : [{ translateY: shift }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
interface SliderProps {
  second: boolean;
  width: number;
  style: StyleProp<ViewStyle>;
}

export function Slider(props: SliderProps) {
  return useContext(Motion) ? (
    <MovingSlider {...props} />
  ) : (
    <View
      style={[
        props.style,
        { width: props.width, left: props.second ? props.width : 0 },
      ]}
    />
  );
}

function MovingSlider({ second, width, style }: SliderProps) {
  const [position] = useState(() => new Animated.Value(second ? 1 : 0));
  useEffect(() => {
    const spring = Animated.spring(position, {
      toValue: second ? 1 : 0,
      damping: 25,
      stiffness: 300,
      mass: 0.9,
      useNativeDriver: true,
    });
    spring.start();

    return () => spring.stop();
  }, [position, second]);

  return (
    <Animated.View
      style={[
        style,
        {
          width,
          transform: [{ translateX: Animated.multiply(position, width) }],
        },
      ]}
    />
  );
}
