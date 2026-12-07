export const demoSellers = [
  { key: "maya", name: "Demo · Maya Chen", bio: "Demo seller. Device upgrades, camera gear, and neatly kept accessories." },
  { key: "jordan", name: "Demo · Jordan Reyes", bio: "Demo seller. Console games and compact setups for shared apartments." },
  { key: "amina", name: "Demo · Amina Patel", bio: "Demo seller. Study gear, desk essentials, and practical campus finds." },
  { key: "eli", name: "Demo · Eli Brooks", bio: "Demo seller. Audio and computer accessories, with a few trade-only items." },
  { key: "noor", name: "Demo · Noor Hassan", bio: "Demo seller. Photography, laptop gear, and items for getting around campus." }
] as const;

type ItemKind = "phone" | "laptop" | "tablet" | "audio" | "keyboard" | "display" | "game" | "accessory" | "camera" | "watch" | "bike" | "home" | "bag";
type ListingType = "SELL" | "TRADE" | "BOTH";
type Seller = typeof demoSellers[number]["key"];
type DemoListing = readonly [
  key: string, seller: Seller, title: string, type: ListingType, price: number | null, kind: ItemKind, description: string
];

export const demoListings = [
  ["iphone-11", "maya", "iPhone 11", "SELL", 160, "phone", "Black 64 GB model with light wear around the case edges. Includes a Lightning cable and a clear case."],
  ["iphone-12", "noor", "iPhone 12", "SELL", 210, "phone", "Blue 128 GB model. Unlocked, with a small mark on the frame and no cracks in the glass."],
  ["iphone-13", "maya", "iPhone 13", "BOTH", 275, "phone", "Midnight 128 GB model. Includes the box and a spare screen protector. Open to a tablet trade."],
  ["iphone-14", "amina", "iPhone 14", "SELL", 340, "phone", "Purple 128 GB model with minor pocket wear. Includes a MagSafe-compatible case and charging cable."],
  ["iphone-15", "noor", "iPhone 15", "BOTH", 430, "phone", "Green 128 GB model. Original box and USB-C cable included. Would consider a compact camera kit."],
  ["iphone-16", "maya", "iPhone 16", "SELL", 540, "phone", "White 128 GB model with a clean screen and an included protective case. No wall adapter."],
  ["macbook-air-m1", "amina", "MacBook Air M1", "SELL", 380, "laptop", "13-inch, 8 GB RAM and 256 GB storage. Includes the USB-C charger. A small scuff on the lid."],
  ["macbook-pro-m2", "noor", "MacBook Pro M2", "BOTH", 590, "laptop", "13-inch with 16 GB RAM and 512 GB storage. Charger included. Would consider a lighter laptop."],
  ["dell-xps", "eli", "Dell XPS 13 Laptop", "SELL", 365, "laptop", "Compact 13-inch XPS with 16 GB RAM, a 512 GB SSD, and its original charger."],
  ["ipad-air", "amina", "iPad Air", "BOTH", 310, "tablet", "Fourth-generation Wi-Fi model with 64 GB storage and a folio case. No stylus included."],
  ["galaxy-s23", "maya", "Samsung Galaxy S23", "SELL", 315, "phone", "Unlocked 128 GB handset in cream. Includes a USB-C cable and a spare case."],
  ["sony-xm4", "eli", "Sony WH-1000XM4 Headphones", "SELL", 125, "audio", "Over-ear noise-cancelling headphones with the travel case, audio cable, and charging lead."],
  ["airpods-pro", "maya", "AirPods Pro", "SELL", 105, "audio", "Second-generation earbuds with charging case. Cleaned and supplied with spare silicone tips."],
  ["mechanical-keyboard", "eli", "Compact Mechanical Keyboard", "TRADE", null, "keyboard", "Hot-swappable 65% board with tactile switches and a USB-C cable. Looking for a wireless mouse."],
  ["gaming-monitor", "jordan", "27-inch Gaming Monitor", "BOTH", 145, "display", "1440p display with an adjustable stand and a DisplayPort cable. Would trade for desk audio gear."],
  ["playstation-5", "jordan", "PlayStation 5", "SELL", 345, "game", "Disc edition with one controller, power cable, and HDMI lead. Light marks on the side panels."],
  ["nintendo-switch", "jordan", "Nintendo Switch", "BOTH", 165, "game", "Includes dock, power adapter, and two Joy-Con controllers. Looking for a handheld-friendly projector."],
  ["xbox-series-s", "jordan", "Xbox Series S", "SELL", 165, "game", "512 GB console with one wireless controller, HDMI cable, and power lead. Digital games only."],
  ["gaming-mouse", "eli", "Wireless Gaming Mouse", "SELL", 39, "accessory", "Lightweight mouse with USB receiver, charging cable, and two spare grip strips."],
  ["usb-c-dock", "noor", "USB-C Docking Station", "BOTH", 55, "accessory", "Desktop dock with HDMI, Ethernet, card reader, and USB ports. Power supply included."],
  ["bluetooth-speaker", "eli", "Portable Bluetooth Speaker", "SELL", 38, "audio", "Compact splash-resistant speaker with USB-C charging. Small nick in the outer fabric."],
  ["canon-camera", "noor", "Canon EOS Camera Kit", "BOTH", 320, "camera", "Entry-level mirrorless body with kit zoom, battery, and charger. Includes a padded shoulder bag."],
  ["smartwatch", "maya", "GPS Smartwatch", "TRADE", null, "watch", "Fitness tracking watch with two straps and charger. Looking for wireless earbuds."],
  ["bicycle", "noor", "Commuter Bicycle", "BOTH", 145, "bike", "Medium-frame city bike with a rear rack, bell, and front light. Tuned up for everyday rides."],
  ["desk-lamp", "amina", "Adjustable LED Desk Lamp", "TRADE", null, "home", "Clamp-mount reading lamp with dimmer. Would swap it for a small plant stand or calculator."],
  ["backpack", "amina", "Water-resistant Laptop Backpack", "SELL", 36, "bag", "Padded 15-inch laptop sleeve, bottle pocket, and room for books. All zips work."],
  ["office-chair", "amina", "Mesh Office Chair", "SELL", 70, "home", "Breathable task chair with adjustable height and tilt. Normal wear on the armrests."],
  ["mini-projector", "jordan", "Portable Mini Projector", "BOTH", 80, "display", "Compact HDMI projector with remote and stand. Best used in a dark room."],
  ["computer-speakers", "eli", "Compact Computer Speakers", "TRADE", null, "audio", "Pair of powered desktop speakers with a 3.5 mm input. Interested in a USB-C hub."],
  ["tablet", "amina", "10-inch Android Tablet", "SELL", 90, "tablet", "Wi-Fi tablet for reading, notes, and streaming. Includes folio cover and charger."],
  ["external-ssd", "noor", "1 TB External SSD", "SELL", 60, "accessory", "Pocket-size USB-C drive. Includes a short USB-C cable and has been wiped for the next owner."],
  ["gaming-controller", "jordan", "Wireless Gaming Controller", "TRADE", null, "game", "Mostly used on PC. Includes a USB-C lead. Looking for a compact gaming mouse."],
  ["calculator", "amina", "Graphing Calculator", "SELL", 46, "accessory", "Graphing calculator with sliding cover. Keys and display are in working order."]
] as const satisfies readonly DemoListing[];
