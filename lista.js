// Lista inicial de la despensa (sacada de Workflowy).
// Formato de cada categoría: [icono, nombre, [entradas]]
// Cada entrada es un producto [icono, nombre, importante?, nota?]
// o una subcategoría [icono, nombre, [productos]].
// Si un producto se repite con el mismo nombre en varias categorías, es EL MISMO:
// al marcarlo en una se marca en todas.
// Solo se usa la primera vez o al pulsar «Restaurar lista original».
const LISTA_ORIGINAL = [
  ["🥣", "Desayuno y merienda", [
    ["☕", "Café"],
    ["🌽", "Copos de maíz"],
    ["🥛", "Leche"],
    ["🥣", "Cereales de Mariola"],
    ["🍫", "Cola Cao"],
    ["🧀", "Queso Cottage"],
    ["🧀", "Queso de Burgos"],
    ["🫓", "Tortitas de legumbres"],
    ["🧃", "Yogures líquidos"],
    ["🧀", "Mini BabyBell"],
    ["🍞", "Pan de molde integral"],
    ["🍞", "Pan de molde cereales"],
    ["🍓", "Mermelada de fresa"],
    ["🌾", "Harina de bizcocho"]
  ]],
  ["🍲", "Comida", [
    ["🥦", "Verdura y vegetales", [
      ["🧅", "Cebollas"],
      ["🥔", "Patatas"],
      ["🥕", "Zanahorias"],
      ["🧄", "Ajos"],
      ["🥦", "Brócoli"],
      ["🥬", "Espinacas"],
      ["🍒", "Tomates cherry"],
      ["🍅", "Tomates pera"],
      ["🥒", "Calabacines"],
      ["🎃", "Calabaza"]
    ]],
    ["🐟", "Carne, pescado y huevos", [
      ["🥚", "Huevos"],
      ["🐟", "Merluza congelada"],
      ["🐠", "Pescado"],
      ["🍗", "Pollo"],
      ["🍤", "Merluza empanada"],
      ["🦃", "Filetes de pollo o pavo"],
      ["🦐", "Gambas congeladas"]
    ]],
    ["❄️", "Precocinados y congelados", [
      ["🍛", "Arroz con verduras"]
    ]],
    ["🫘", "Legumbres, arroz y pasta", [
      ["🫘", "Lentejas"],
      ["🫘", "Garbanzos"],
      ["🫘", "Judías pintas"],
      ["🍚", "Arroz"],
      ["🍝", "Pasta"]
    ]]
  ]],
  ["🌙", "Cena", [
    ["🌯", "Tortillas de trigo o avena"],
    ["🥚", "Huevos"],
    ["🧀", "Queso de Burgos"],
    ["🍖", "Jamón"],
    ["🧀", "Queso en lonchas"],
    ["🥙", "Hummus"],
    ["🥫", "Sardinas"],
    ["🐟", "Caballa"]
  ]],
  ["🧼", "Aseo", [
    ["🦷", "Pasta de dientes"],
    ["🪥", "Cepillos de dientes"],
    ["🧴", "Champú"],
    ["🧼", "Gel de ducha"]
  ]],
  ["🧽", "Limpieza", [
    ["🧺", "Detergente lavadora"],
    ["🍽️", "Detergente lavavajillas"],
    ["🧽", "Lavavajillas a mano"],
    ["🫙", "Vinagre de limpieza"],
    ["🧪", "Lejía"]
  ]],
  ["🐦", "Mascotas", [
    ["🌾", "Comida periquitas"]
  ]]
];
