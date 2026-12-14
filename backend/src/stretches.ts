/**
 * Classic stretches and yoga poses that free-exercise-db does not have. Written for this app.
 * holdSec for held stretches, reps for moving ones; perSide = do both sides.
 */
export interface Stretch {
  slug: string;
  name: string;
  category: "Stretching" | "Yoga & Pilates";
  kind: "Static stretch" | "Dynamic warm-up";
  muscle: string;
  secondary: string[];
  met: number;
  holdSec?: number;
  reps?: number;
  perSide: boolean;
  level: "beginner" | "intermediate";
  equipment: string;
  instructions: string[];
}

const s = (x: Omit<Stretch, "category" | "kind" | "met" | "equipment"> & Partial<Pick<Stretch, "category" | "kind" | "met" | "equipment">>): Stretch => ({
  category: "Stretching",
  kind: x.reps ? "Dynamic warm-up" : "Static stretch",
  met: x.reps ? 2.8 : 2.3,
  equipment: "body only",
  ...x,
});

export const STRETCHES: Stretch[] = [
  s({
    slug: "vitals-cobra-pose",
    name: "Cobra Pose (Bhujangasana)",
    muscle: "Core",
    secondary: ["Back", "Chest"],
    holdSec: 20,
    perSide: false,
    level: "beginner",
    instructions: [
      "Lie face down with your legs straight and the tops of your feet on the floor.",
      "Place your palms under your shoulders, elbows close to your body.",
      "Press gently through your hands and lift your chest, keeping your hips and thighs on the floor.",
      "Straighten your arms only as far as your lower back is comfortable; keep your shoulders away from your ears.",
      "Breathe slowly, hold, then lower down with control.",
    ],
  }),
  s({
    slug: "vitals-sphinx-pose",
    name: "Sphinx Pose (Salamba Bhujangasana)",
    muscle: "Back · Lower back (erector spinae)",
    secondary: ["Core"],
    holdSec: 45,
    perSide: false,
    level: "beginner",
    instructions: [
      "Lie face down and place your forearms on the floor, elbows under your shoulders.",
      "Lift your chest by pressing the forearms down, keeping your hips on the floor.",
      "Relax your buttocks and let the lower back settle into a gentle curve.",
      "Hold and breathe; come down if you feel pinching in the lower back.",
    ],
  }),
  s({
    slug: "vitals-downward-dog",
    name: "Downward Dog (Adho Mukha Svanasana)",
    muscle: "Hamstrings",
    secondary: ["Calves", "Shoulders", "Back"],
    holdSec: 30,
    perSide: false,
    level: "beginner",
    instructions: [
      "Start on hands and knees, hands slightly ahead of your shoulders.",
      "Tuck your toes and lift your hips up and back to make an upside-down V.",
      "Press the floor away with your hands and lengthen your spine; bend the knees a little if your back rounds.",
      "Let your heels sink toward the floor to stretch the calves.",
      "Hold, then lower your knees to come out.",
    ],
  }),
  s({
    slug: "vitals-butterfly-stretch",
    name: "Butterfly Stretch (Baddha Konasana)",
    muscle: "Hips · Adductors (inner thigh)",
    secondary: ["Glutes"],
    holdSec: 45,
    perSide: false,
    level: "beginner",
    instructions: [
      "Sit tall and bring the soles of your feet together, knees out to the sides.",
      "Hold your feet and draw your heels toward you as far as is comfortable.",
      "Let your knees drop toward the floor; don't push them down with force.",
      "For a deeper stretch, hinge forward from the hips with a long back.",
    ],
  }),
  s({
    slug: "vitals-pigeon-pose",
    name: "Pigeon Pose (Eka Pada Kapotasana prep)",
    muscle: "Glutes · Gluteus maximus",
    secondary: ["Hips"],
    holdSec: 45,
    perSide: true,
    level: "intermediate",
    instructions: [
      "From hands and knees, bring your right knee forward behind your right wrist, shin angled across the mat.",
      "Slide your left leg straight back with the top of the foot on the floor.",
      "Keep your hips level; put a folded towel under the right hip if it lifts.",
      "Stay upright on your hands, or walk your hands forward and fold over the front leg.",
      "Hold, then switch sides. Skip it if you feel knee pain.",
    ],
  }),
  s({
    slug: "vitals-lizard-pose",
    name: "Lizard Pose (Utthan Pristhasana)",
    muscle: "Hips · Hip flexors",
    secondary: ["Hamstrings", "Glutes"],
    holdSec: 30,
    perSide: true,
    level: "intermediate",
    instructions: [
      "From a lunge with the right foot forward, place both hands on the floor inside the right foot.",
      "Lower the back knee to the floor and walk the right foot slightly out to the side.",
      "Sink your hips forward and down; lower onto your forearms if it is comfortable.",
      "Hold, then switch sides.",
    ],
  }),
  s({
    slug: "vitals-doorway-chest-stretch",
    name: "Doorway Chest Stretch",
    muscle: "Chest",
    secondary: ["Shoulders"],
    holdSec: 30,
    perSide: false,
    level: "beginner",
    equipment: "other",
    instructions: [
      "Stand in a doorway and place your forearms on the frame, elbows at shoulder height.",
      "Step one foot forward and gently lean through the doorway until you feel a stretch across the chest.",
      "Keep your back straight and your shoulders down.",
      "Raise the elbows higher to stretch the lower chest, lower them for the upper chest.",
    ],
  }),
  s({
    slug: "vitals-seated-spinal-twist",
    name: "Seated Spinal Twist (Ardha Matsyendrasana)",
    muscle: "Core · Obliques",
    secondary: ["Back", "Glutes"],
    holdSec: 30,
    perSide: true,
    level: "beginner",
    instructions: [
      "Sit with both legs straight. Bend your right knee and place the right foot outside the left knee.",
      "Put your right hand on the floor behind you and sit tall.",
      "Hug the right knee with your left arm, or hook your left elbow outside it.",
      "Breathe in to lengthen, breathe out to turn to the right, starting from the belly.",
      "Hold, then switch sides.",
    ],
  }),
  s({
    slug: "vitals-thread-the-needle",
    name: "Thread the Needle (upper back)",
    muscle: "Back · Middle traps & rhomboids",
    secondary: ["Shoulders"],
    holdSec: 30,
    perSide: true,
    level: "beginner",
    instructions: [
      "Start on hands and knees.",
      "Slide your right arm under your left arm along the floor, palm up.",
      "Lower your right shoulder and the side of your head to the floor.",
      "Keep the hips over the knees; press the left hand down to deepen the twist.",
      "Hold, then switch sides.",
    ],
  }),
  s({
    slug: "vitals-happy-baby",
    name: "Happy Baby Pose (Ananda Balasana)",
    muscle: "Hips · Adductors (inner thigh)",
    secondary: ["Back", "Hamstrings"],
    holdSec: 30,
    perSide: false,
    level: "beginner",
    instructions: [
      "Lie on your back and bring your knees toward your armpits.",
      "Hold the outsides of your feet (or your ankles or shins), soles facing the ceiling.",
      "Gently pull down while keeping your lower back and tailbone on the floor.",
      "Rock slowly side to side if that feels good.",
    ],
  }),
  s({
    slug: "vitals-standing-forward-fold",
    name: "Standing Forward Fold (Uttanasana)",
    muscle: "Hamstrings",
    secondary: ["Calves", "Back"],
    holdSec: 30,
    perSide: false,
    level: "beginner",
    instructions: [
      "Stand with your feet hip-width apart.",
      "Hinge forward from the hips, keeping a long spine, and let your upper body hang.",
      "Bend your knees as much as you need to rest your belly on your thighs.",
      "Let your head and arms hang heavy, or hold opposite elbows.",
      "Roll up slowly to come out.",
    ],
  }),
  s({
    slug: "vitals-seated-forward-bend",
    name: "Seated Forward Bend (Paschimottanasana)",
    muscle: "Hamstrings",
    secondary: ["Calves", "Back"],
    holdSec: 45,
    perSide: false,
    level: "beginner",
    instructions: [
      "Sit with both legs straight in front of you, toes pointing up.",
      "Breathe in and reach your arms up to lengthen your spine.",
      "Breathe out and hinge forward from the hips, reaching for your shins, ankles or feet.",
      "Keep your chest moving toward your thighs instead of rounding your back to reach further.",
    ],
  }),
  s({
    slug: "vitals-triangle-pose",
    name: "Triangle Pose (Trikonasana)",
    muscle: "Hamstrings",
    secondary: ["Core", "Hips"],
    holdSec: 30,
    perSide: true,
    level: "beginner",
    instructions: [
      "Stand with your feet about a leg's length apart. Turn the right foot out and the left foot slightly in.",
      "Raise your arms out to the sides at shoulder height.",
      "Reach forward over the right leg, then lower the right hand to your shin, ankle or a block.",
      "Stretch the left arm up and open your chest toward the side.",
      "Keep both legs straight but not locked. Hold, then switch sides.",
    ],
  }),
  s({
    slug: "vitals-wrist-flexor-stretch",
    name: "Wrist Flexor Stretch (palm up)",
    muscle: "Forearms · Wrist flexors",
    secondary: [],
    holdSec: 20,
    perSide: true,
    level: "beginner",
    instructions: [
      "Hold your right arm straight out in front of you, palm facing up.",
      "With your left hand, gently bend the right fingers down and back toward you.",
      "Feel the stretch on the inside of the forearm. Hold, then switch sides.",
      "Useful after long phone or keyboard use, and after gripping heavy weights.",
    ],
  }),
  s({
    slug: "vitals-wrist-extensor-stretch",
    name: "Wrist Extensor Stretch (palm down)",
    muscle: "Forearms · Wrist extensors",
    secondary: [],
    holdSec: 20,
    perSide: true,
    level: "beginner",
    instructions: [
      "Hold your right arm straight out in front of you, palm facing down.",
      "With your left hand, gently bend the right hand down toward you.",
      "Feel the stretch on the back of the forearm. Hold, then switch sides.",
    ],
  }),
  s({
    slug: "vitals-sun-salutation",
    name: "Sun Salutation (Surya Namaskar)",
    category: "Yoga & Pilates",
    met: 3.3, // Compendium: yoga, Surya Namaskar
    muscle: "Full body",
    secondary: ["Hamstrings", "Shoulders", "Core", "Back"],
    reps: 5,
    perSide: false,
    level: "beginner",
    instructions: [
      "One round is 12 poses, moving with the breath.",
      "Prayer pose, then raised arms (breathe in), then forward fold (out).",
      "Right leg back into a low lunge (in), then plank, then knees, chest and chin down (out).",
      "Cobra (in), then downward dog (out), then right leg forward into a low lunge (in).",
      "Forward fold (out), then raised arms (in), then prayer pose (out). Repeat leading with the left leg.",
      "Go slowly at first; a round takes about a minute.",
    ],
  }),
];
