package Project;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioSystem;
import javax.sound.sampled.SourceDataLine;
import java.awt.*;
import java.awt.event.*;
import java.awt.image.BufferedImage;
import java.awt.image.DataBufferInt;
import java.util.*;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.IntStream;


public class VRCampusExplorer extends JFrame {

    static final Color BG = new Color(231, 227, 216);      
    static final Color PANEL = new Color(242, 239, 230);
    static final Color ACCENT = new Color(138, 47, 39);    // gate maroon
    static final Color TEXT = new Color(35, 36, 31);       // ink
    static final Color SOFT = new Color(93, 94, 84);
    static final Color LINE = new Color(206, 201, 188);
    static final Color SEAT_ACCENT = new Color(63, 106, 71);


    static class Building {
        final String name, info, hours;
        final double x, z, w, d, h;      // centre, width, depth, height (metres)
        final int wall;                  // wall colour
        final boolean brick, pitched;    // brick or plaster; sloped or flat roof
        final boolean hangout;           // true if open-air hangout destination (custom 3D geometry)
        boolean visited;

        Building(String name, double x, double z, double w, double d, double h, int wall,
                 boolean brick, boolean pitched, boolean hangout, String hours, String info) {
            this.name = name; this.x = x; this.z = z; this.w = w; this.d = d; this.h = h;
            this.wall = wall; this.brick = brick; this.pitched = pitched; this.hangout = hangout;
            this.hours = hours; this.info = info;
        }

        Building(String name, double x, double z, double w, double d, double h, int wall,
                 boolean brick, boolean pitched, String hours, String info) {
            this(name, x, z, w, d, h, wall, brick, pitched, false, hours, info);
        }

        /** Distance from a point to the building's footprint. */
        double distanceTo(double px, double pz) {
            double dx = Math.max(Math.abs(px - x) - w / 2, 0);
            double dz = Math.max(Math.abs(pz - z) - d / 2, 0);
            return Math.hypot(dx, dz);
        }

        @Override public String toString() { return (visited ? "[*] " : "    ") + name; }
    }

    /** Interactive seat spot (bench, chair, amphitheatre tier, gazebo seat). */
    static class Seat {
        final String name;
        final double x, y, z;
        final double yaw; // viewing yaw when seated (or NaN for free look)

        Seat(String name, double x, double y, double z, double yaw) {
            this.name = name; this.x = x; this.y = y; this.z = z; this.yaw = yaw;
        }

        double distanceTo(double px, double pz) {
            return Math.hypot(px - x, pz - z);
        }
    }

    /** Campus birds that rest, peck, and fly away when the explorer approaches. */
    static class Bird {
        final double originX, originY, originZ;
        double x, y, z;
        double peckTimer;
        boolean pecking;
        final int type; // 0 = pigeon, 1 = sparrow, 2 = white garden dove
        final double scale;
        boolean flying, gone;
        double flyTimer, wingPhase;
        double flyVX, flyVZ;

        Bird(double x, double y, double z, int type, double scale) {
            this.originX = x; this.originY = y; this.originZ = z;
            this.x = x; this.y = y; this.z = z;
            this.type = type; this.scale = scale;
            this.peckTimer = Textures.R.nextDouble() * 2.5;
        }

        void update(double dt, double playerX, double playerZ) {
            if (gone) return;
            double playerDist = Math.hypot(playerX - x, playerZ - z);
            if (!flying && playerDist < 4.5) {
                flying = true;
                pecking = false;
                flyTimer = 0;
                double dx = x - playerX, dz = z - playerZ;
                double len = Math.max(0.01, Math.hypot(dx, dz));
                flyVX = dx / len * 8.0 + (Textures.R.nextDouble() - 0.5) * 3.0;
                flyVZ = dz / len * 8.0 + (Textures.R.nextDouble() - 0.5) * 3.0;
                BirdSound.play();
            }
            if (flying) {
                flyTimer += dt;
                wingPhase += dt * 18.0;
                x += flyVX * dt;
                z += flyVZ * dt;
                y = originY + 1.2 + Math.abs(Math.sin(wingPhase)) * 0.8 + flyTimer * 1.3;
                if (flyTimer > 3.5 || y > 15) gone = true;
                return;
            }
            peckTimer -= dt;
            if (peckTimer <= 0) {
                pecking = !pecking;
                peckTimer = pecking ? (0.4 + Textures.R.nextDouble() * 0.9)
                        : (1.2 + Textures.R.nextDouble() * 2.8);
                if (!pecking && Textures.R.nextInt(3) == 0) {
                    x = originX + (Textures.R.nextDouble() - 0.5) * 0.5;
                    z = originZ + (Textures.R.nextDouble() - 0.5) * 0.5;
                }
            }
            y = originY;
        }

        Texture getTexture(Scene scene) {
            if (type == 0) return pecking ? scene.pigeonPeck : scene.pigeonRest;
            if (type == 1) return pecking ? scene.sparrowPeck : scene.sparrowRest;
            return pecking ? scene.dovePeck : scene.doveRest;
        }
    }

    /** Small synthesized flutter sound; no external audio files are required. */
    static class BirdSound {
        private static long lastPlayed = 0;
        static synchronized void play() {
            if (System.currentTimeMillis() - lastPlayed < 180) return;
            lastPlayed = System.currentTimeMillis();
            Thread thread = new Thread(() -> {
                try {
                    final int rate = 22050, durationMs = 350;
                    AudioFormat format = new AudioFormat(rate, 16, 1, true, false);
                    SourceDataLine line = AudioSystem.getSourceDataLine(format);
                    line.open(format); line.start();
                    byte[] audio = new byte[durationMs * rate / 1000 * 2];
                    Random random = new Random();
                    for (int i = 0; i < audio.length; i += 2) {
                        double t = (double) i / audio.length;
                        double envelope = Math.sin(Math.PI * t);
                        double noise = random.nextDouble() * 2.0 - 1.0;
                        double flutter = Math.abs(Math.sin(t * 35)) * 0.6
                                + Math.abs(Math.sin(t * 55)) * 0.4;
                        short sample = (short) (noise * envelope * flutter * 5400);
                        audio[i] = (byte) (sample & 0xFF);
                        audio[i + 1] = (byte) ((sample >> 8) & 0xFF);
                    }
                    line.write(audio, 0, audio.length);
                    line.drain(); line.stop(); line.close();
                } catch (Exception ex) {
                    // Audio may be unavailable on some systems; keep the tour running.
                }
            }, "bird-flutter-audio");
            thread.setDaemon(true);
            thread.start();
        }
    }

    // Names and facilities follow the college's published material. Positions, sizes, colours
    // and most timings are illustrative: edit them to match the real campus.
    static final double HOSTEL_X = -24;     // the hostel, its gate and walkway line up on this x position

    // L-shaped College Shop: the front arm runs east-west (Stationery Shop at its east end), the back arm runs north from its west end (Print Shop)
    static final double SHOP_X1 = -33, SHOP_X2 = -18, SHOP_XV = -27.5, SHOP_Z1 = 29, SHOP_ZM = 34.5, SHOP_Z2 = 41, SHOP_DOOR_X = -25;
    static final double SCULPT_X = 52, SCULPT_Z = 0;                           // astronaut sculpture at the end of the east road
    // Green Building: four enterable floors (3.2 m apart), stairs in the north-east corner
    static final double GB_X1 = -48, GB_X2 = -32, GB_Z1 = 13, GB_Z2 = 27, GB_DOOR_X = -40, GB_DOOR_HW = 1.8;
    static final double GB_STAIR_Z0 = 23.0, GB_STAIR_Z1 = 25.5;                       // flights run north from z0 to z1, then a landing up to the back wall
    static final double GB_XA1 = -35.9, GB_XA2 = -34.15, GB_XB1 = -33.95, GB_XB2 = -32.2;   // up-lane (west) and down-lane (east)
    static final double GB_HOLE_X1 = -35.95, GB_HOLE_X2 = -32.06, GB_HOLE_Z1 = 23.0, GB_HOLE_Z2 = 26.94;
    static final double[][] GB_WALLS = {                                               // inner partitions, same on every floor (doors are the gaps)
        {-47.94, 18, -45.4, 18}, {-43.8, 18, -39.8, 18}, {-38.2, 18, -36.0, 18},
        {-36.0, 18, -36.0, 26.94}, {-42.0, 18, -42.0, 26.94}};
    static final String[] GB_FLOOR_NAMES = {"Ground Floor  -  Reception & Admin Office", "First Floor  -  Classrooms",
        "Second Floor  -  Computer Labs", "Third Floor  -  Library & Staff Room"};
    static double gbFloorY(int level) { return 3.2 * level + 0.05; }
    static boolean insideGreen(double x, double z) { return x > GB_X1 + 0.05 && x < GB_X2 - 0.05 && z > GB_Z1 + 0.02 && z < GB_Z2 - 0.05; }

    /** Walking height on the stairs. NaN if (x, z) is not in the stair well, -1 if blocked, otherwise the floor height. */
    static double gbStair(double x, double z, double feet) {
        if (x < GB_HOLE_X1 || x > GB_HOLE_X2 || z < GB_HOLE_Z1 || z > GB_HOLE_Z2) return Double.NaN;
        double base;
        boolean laneA = x >= GB_XA1 && x <= GB_XA2, laneB = x >= GB_XB1 && x <= GB_XB2;
        if (z <= GB_STAIR_Z1) {
            double t = (z - GB_STAIR_Z0) / (GB_STAIR_Z1 - GB_STAIR_Z0);
            if (laneA) base = 1.6 * t; else if (laneB) base = 1.6 + 1.6 * (1 - t); else return -1;
        } else {
            if (x < GB_XA1 || x > GB_XB2) return -1;
            base = 1.6;
        }
        double best = -1, bestDiff = 0.7;
        for (int level = 0; level <= 2; level++) {
            double y = gbFloorY(level) + base, diff = Math.abs(y - feet);
            if (diff < bestDiff) { bestDiff = diff; best = y; }
        }
        return best;
    }

    static final double CANTEEN_X = 72, CANTEEN_Z = -40;                       // the point of the V-shaped canteen
    static final double KIOSK_X = CANTEEN_X - 10.2, KIOSK_Z = CANTEEN_Z + 4.6; // automatic bill generator
    static final String[][] MENU = {{"Tea", "12"}, {"Coffee", "20"}, {"Veg Meals", "70"}, {"Chicken Biryani", "120"},
            {"Idli (2 pcs)", "30"}, {"Masala Dosa", "45"}, {"Samosa", "15"}, {"Veg Puff", "20"}, {"Fresh Juice", "40"},
            {"Lemon Soda", "25"}, {"Notebook", "60"}, {"Pen", "10"}};
    static final double STATUE_X = 41;      // lamp position near the end of the east road

    // Layout (Java frame: x east, z north; the gate is on the west and you walk in towards the east).
    static final List<Building> BUILDINGS = List.of(
        new Building("Green Building", -40, 20, 16, 14, 12.8, 0xCFE0BE, false, false, "Sample: 8:30 AM - 4:30 PM",
            "Four-floor building on the left side as you walk in from the entrance. Walk in through the front door: reception on the ground floor, then take the stairs at the east end of the hall to the classrooms, computer labs and the library."),
        new Building("A-Block", -45, -43, 18, 14, 12.8, 0xEADFC4, false, false, "Sample: 8:30 AM - 4:30 PM",
            "Four-floor academic block on the right side, a few steps inside the entrance."),
        new Building("College Shop", -25.5, 35, 15, 12, 4.2, 0xE8C77A, false, false, "Sample: 8:00 AM - 6:00 PM",
            "The L-shaped college shop, between the Green Building and the B-Block. Walk in: the Print Shop is at the far end of the back arm and the Stationery Shop is at the east end, each with a glass screen to keep the shopkeepers safe."),
        new Building("B-Block", 0, 50, 16, 14, 9.6, 0xD8D2C4, false, false, "Sample: 8:30 AM - 4:30 PM",
            "Three-floor academic block, straight ahead behind the end of the road on the left side."),
        new Building("C-Block", 24, -58, 32, 16, 22.4, 0xEFE3C8, false, false, "Sample: 8:30 AM - 4:30 PM",
            "The huge, wide seven-floor block in the centre of the campus, on the right as you walk in."),
        new Building("Main Gate", -58, 0, 4, 14, 7, 0x8E2F2A, false, false, true, "Sample: open all day",
            "College entrance on the Chennai-Bangalore Highway (NH-48), Kuthambakkam."),
        new Building("Outside Front Gate (NH-48)", -78, 0, 8, 14, 7, 0x8E2F2A, false, false, true, "Open 24/7",
            "View of the Rajalakshmi Institute of Technology entrance arch and front gate from the Chennai-Bengaluru National Highway (NH-48), Kuthambakkam."),
        new Building("Meet-up Spots", -15, 44, 12, 20, 3, 0x948B7E, false, false, true, "Open 24/7",
            "Three resting places behind the College Shop: a pergola, and two table-and-bench seats (one with an umbrella)."),
        new Building("Resting Area", -3.5, -33, 58, 46, 3, 0x6FA05A, false, false, true, "Open 24/7",
            "A huge shaded resting area between the A-Block and the C-Block: a round hut in the middle, lots of trees, benches and table seats."),
        new Building("Steve Jobs", 48, 78, 16, 14, 9.6, 0xDCE3E6, false, false, "Sample: 8:30 AM - 4:30 PM",
            "Three-floor block at the east end of the back row, to the right of the Girls Mess, in line with the EPL LAB and MEC LAB."),
        new Building("Girls Mess", 24, 78, 20, 14, 6.4, 0xE9D2A6, false, false, "Sample: 7:00 AM - 9:00 PM",
            "The Girls Mess (dining hall) in the back row, in line with the EPL LAB and MEC LAB, with a gap between it and the MEC LAB. The curved path runs behind the B-Block and ends in front of the Girls Mess."),
        new Building("Astronaut Sculpture", SCULPT_X, SCULPT_Z, 10, 10, 3, 0xC4C8CC, false, false, true, "Open 24/7",
            "A life-size steel astronaut sculpture made of stacked slats, with a bright orange frame beside it, standing on a white platform at the end of the east road, between the Steve Jobs block and the C-Block."),
        new Building("EPL LAB", -10, 78, 8, 14, 9.6, 0xE3DACB, false, false, "Sample: 8:30 AM - 4:30 PM",
            "Three-floor lab block in the back row behind the B-Block, in line with the MEC LAB and the Girls Mess. A paved walkway runs between it and the MEC LAB."),
        new Building("MEC LAB", 4, 78, 8, 14, 9.6, 0xE3DACB, false, false, "Sample: 8:30 AM - 4:30 PM",
            "Three-floor lab block in the back row behind the B-Block, next to the EPL LAB, with a gap between it and the Girls Mess.")
    );

    /** Wide curved path behind the B-Block, from the College Shop to the Girls Mess (Catmull-Rom through these points). */
    static final double[][] PATH = curve(new double[][]{{-25, 38.5}, {-27.5, 48}, {-23, 58}, {-12, 64.5}, {0, 65.5},
            {8, 65.5}, {16, 66}, {24, 66.5}});
    static final double PATH_HALF = 2.8;

    static double[][] curve(double[][] c) {
        List<double[]> out = new ArrayList<>();
        for (int i = 0; i < c.length - 1; i++) {
            double[] p0 = c[Math.max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(c.length - 1, i + 2)];
            for (int k = 0; k < 16; k++) {
                double t = k / 16.0, t2 = t * t, t3 = t2 * t;
                out.add(new double[]{
                    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
                    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)});
            }
        }
        out.add(c[c.length - 1]);
        return out.toArray(new double[0][]);
    }

    static boolean onPath(double x, double z, double half) {
        if (z < 30 || z > 72 || x < -36 || x > 41) return false;
        for (int i = 0; i + 1 < PATH.length; i++) {
            double ax = PATH[i][0], az = PATH[i][1], bx = PATH[i + 1][0], bz = PATH[i + 1][1];
            double dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
            if (Math.hypot(x - (ax + t * dx), z - (az + t * dz)) < half) return true;
        }
        return false;
    }

    // =====================================================================
    //  Textures (all generated in code, with mip levels to reduce shimmer)
    // =====================================================================
    /** Alpha: 0 = see-through, 254 = window glass (can glow at night), 255 = solid. */
    static class Texture {
        final int[][] px;
        final int[] w, h;

        Texture(BufferedImage img) {
            int levels = 1;
            while ((img.getWidth() >> levels) > 0 && (img.getHeight() >> levels) > 0) levels++;
            px = new int[levels][];
            w = new int[levels];
            h = new int[levels];
            w[0] = img.getWidth();
            h[0] = img.getHeight();
            px[0] = img.getRGB(0, 0, w[0], h[0], null, 0, w[0]);
            for (int l = 1; l < levels; l++) {
                w[l] = w[l - 1] / 2;
                h[l] = h[l - 1] / 2;
                px[l] = new int[w[l] * h[l]];
                for (int y = 0; y < h[l]; y++)
                    for (int x = 0; x < w[l]; x++) {
                        int r = 0, g = 0, b = 0, solid = 0, glass = 0;
                        for (int k = 0; k < 4; k++) {
                            int c = px[l - 1][(2 * y + k / 2) * w[l - 1] + 2 * x + k % 2];
                            if ((c >>> 24) < 128) continue;
                            solid++;
                            if ((c >>> 24) == 254) glass++;
                            r += c >> 16 & 255; g += c >> 8 & 255; b += c & 255;
                        }
                        if (solid >= 2)
                            px[l][y * w[l] + x] = (glass * 2 >= solid ? 254 : 255) << 24
                                    | r / solid << 16 | g / solid << 8 | b / solid;
                    }
            }
        }
    }

    static final class Textures {
        static final Random R = new Random(42);

        static BufferedImage blank(int w, int h) { return new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB); }

        static int vary(int rgb, int amount) {
            int n = R.nextInt(amount * 2 + 1) - amount;
            return 0xFF000000 | clamp((rgb >> 16 & 255) + n) << 16
                    | clamp((rgb >> 8 & 255) + n) << 8 | clamp((rgb & 255) + n);
        }

        static BufferedImage noisy(int size, int rgb, int amount) {
            BufferedImage im = blank(size, size);
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++) im.setRGB(x, y, vary(rgb, amount));
            return im;
        }

        static Texture plain(int rgb, int amount) { return new Texture(noisy(64, rgb, amount)); }

        /** Brushed-steel slats laid like bricks, for the astronaut sculpture. */
        static Texture slats() {
            BufferedImage im = blank(128, 128);
            Graphics2D g = im.createGraphics();
            g.setColor(new Color(0x23262B));
            g.fillRect(0, 0, 128, 128);
            for (int row = 0; row < 16; row++) {
                int off = row % 2 == 0 ? 0 : 8;
                for (int col = -1; col < 8; col++) {
                    int x = col * 16 + off, y = row * 8;
                    g.setColor(new Color(vary(row % 3 == 0 ? 0xE2E6EA : 0xB9BFC6, 14)));
                    g.fillRect(x + 1, y + 1, 13, 5);
                    g.setColor(new Color(0x6E747B));
                    g.drawLine(x + 1, y + 6, x + 13, y + 6);
                }
            }
            g.dispose();
            return new Texture(im);
        }

        /** Clear safety glass in a slim aluminium frame: the pane itself is see-through, with a few bright streaks. */
        static Texture glassScreen() {
            BufferedImage im = blank(128, 128);
            Graphics2D g = im.createGraphics();
            g.setColor(new Color(0xC3CDD4));
            g.fillRect(0, 0, 128, 6);
            g.fillRect(0, 122, 128, 6);
            g.fillRect(0, 0, 6, 128);
            g.fillRect(122, 0, 6, 128);
            g.setStroke(new BasicStroke(4));
            g.setColor(new Color(0xEAF6FF));
            g.drawLine(30, 110, 70, 20);
            g.drawLine(60, 118, 100, 28);
            g.setStroke(new BasicStroke(2));
            g.drawLine(80, 112, 104, 56);
            g.dispose();
            return new Texture(im);
        }

        static Texture grass() {
            BufferedImage im = noisy(128, 0x547D36, 16);
            Graphics2D g = im.createGraphics();
            for (int i = 0; i < 1500; i++) {
                g.setColor(new Color(vary(R.nextBoolean() ? 0x6C9A42 : 0x3F6A2A, 10)));
                int x = R.nextInt(128), y = R.nextInt(128);
                g.drawLine(x, y, x + R.nextInt(3) - 1, y - 2 - R.nextInt(3));
            }
            g.dispose();
            return new Texture(im);
        }

        /** Warm reddish-brown laterite soil characteristic of Kuthambakkam / Chennai outskirts. */
        static Texture redEarth() {
            BufferedImage im = noisy(128, 0xA66745, 16);
            Graphics2D g = im.createGraphics();
            for (int i = 0; i < 900; i++) {
                g.setColor(new Color(vary(R.nextBoolean() ? 0x8B5236 : 0xBD7E56, 10)));
                int x = R.nextInt(128), y = R.nextInt(128);
                g.fillRect(x, y, 2, 2);
            }
            g.dispose();
            return new Texture(im);
        }

        /** Rooftop photovoltaic solar panel array texture. */
        static Texture solarPanel() {
            BufferedImage im = noisy(64, 0x1D3557, 4);
            Graphics2D g = im.createGraphics();
            g.setColor(new Color(0x9BB8D3));
            for (int i = 0; i < 64; i += 16) {
                g.drawLine(i, 0, i, 63);
                g.drawLine(0, i, 63, i);
            }
            g.setColor(new Color(0xD8E2EC));
            g.drawRect(0, 0, 63, 63);
            g.dispose();
            return new Texture(im);
        }

        /** RIT College Bus side/front texture (golden yellow with maroon stripe & windows). */
        static Texture collegeBus(boolean front) {
            BufferedImage im = noisy(128, 0xE7AF24, 6);
            Graphics2D g = im.createGraphics();
            // Maroon RIT accent band
            g.setColor(new Color(0x8E2F2A));
            g.fillRect(0, 68, 128, 16);
            g.setColor(new Color(0xF6F3EA));
            g.fillRect(0, 84, 128, 4);
            g.dispose();
            // Tinted windows (alpha = 254 so headlights/interior can glow lightly at dusk)
            int wy0 = front ? 20 : 24, wy1 = front ? 62 : 60;
            for (int y = wy0; y < wy1; y++) {
                for (int x = 0; x < 128; x++) {
                    boolean pillar = front ? (x < 12 || x > 115 || (x > 61 && x < 67))
                            : (x % 26 < 5 || x < 6 || x > 121);
                    if (!pillar) {
                        im.setRGB(x, y, 0xFE233446);
                    }
                }
            }
            if (front) {
                g = im.createGraphics();
                g.setColor(new Color(0x182238));
                g.fillRect(26, 8, 76, 10);
                g.setColor(new Color(0xFFF2AA));
                g.fillRect(10, 94, 20, 12);
                g.fillRect(98, 94, 20, 12);
                g.setColor(new Color(0x2D3138));
                g.fillRect(42, 92, 44, 16);
                g.dispose();
            }
            return new Texture(im);
        }

        static Texture paving() {
            BufferedImage im = noisy(128, 0xB4A794, 10);
            for (int y = 0; y < 128; y++)
                for (int x = 0; x < 128; x++)
                    if (y % 32 < 2 || (x + (y / 32) * 16) % 32 < 2) im.setRGB(x, y, vary(0x80766A, 8));
            return new Texture(im);
        }

        static Texture facade(int wall, boolean brick, boolean door) { return facade(wall, brick, door, false); }

        /** Interior wall: plain paint with the same window openings as the facade (see-through). */
        static Texture interiorWall(int rgb) {
            BufferedImage im = noisy(128, rgb, 4);
            for (int y = 0; y < 128; y++)
                for (int x = 0; x < 128; x++) {
                    boolean win = x >= 30 && x < 98 && y >= 28 && y < 100;
                    boolean frame = x >= 27 && x < 101 && y >= 25 && y < 103;
                    if (win) im.setRGB(x, y, 0);
                    else if (frame) im.setRGB(x, y, 0xFFF2EFE8);
                }
            return new Texture(im);
        }

        /** Dark wooden floor boards for the upper floors. */
        static Texture boards() {
            BufferedImage im = noisy(64, 0xB98F5E, 8);
            for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) if (x % 16 == 0 || (y + (x / 16) * 19) % 40 == 0) im.setRGB(x, y, vary(0x8A6640, 6));
            return new Texture(im);
        }

        /** Shelf front full of coloured book spines. */
        static Texture books() {
            BufferedImage im = noisy(64, 0x7A5230, 4);
            int[] cols = {0xB5352B, 0x2D5C9E, 0xD4A530, 0x3E8056, 0x7B4A94, 0xE8E2D2, 0xC86A2A};
            Graphics2D g = im.createGraphics();
            for (int row = 0; row < 4; row++) {
                int x = 1;
                while (x < 62) {
                    int w2 = 3 + R.nextInt(4), hh = 10 + R.nextInt(5);
                    g.setColor(new Color(cols[R.nextInt(cols.length)]));
                    g.fillRect(x, row * 16 + 15 - hh, w2, hh);
                    x += w2 + 1;
                }
                g.setColor(new Color(0x5A3A20));
                g.fillRect(0, row * 16 + 15, 64, 1);
            }
            g.dispose();
            return new Texture(im);
        }

        /** Whiteboard / notice board face. */
        static Texture board(int rgb, int line) {
            BufferedImage im = noisy(64, rgb, 3);
            Graphics2D g = im.createGraphics();
            g.setColor(new Color(line));
            for (int i = 0; i < 5; i++) g.drawLine(6, 10 + i * 10, 20 + (i * 17) % 36, 10 + i * 10);
            g.dispose();
            return new Texture(im);
        }

        static Texture facade(int wall, boolean brick, boolean door, boolean open) {
            BufferedImage im = noisy(128, wall, brick ? 8 : 5);
            if (brick) {
                for (int y = 0; y < 128; y += 8)
                    for (int x = -16; x < 128; x += 16) {
                        int shift = (y / 8 % 2) * 8, tone = R.nextInt(31) - 15;
                        for (int yy = y; yy < y + 8; yy++)
                            for (int xx = x + shift; xx < x + shift + 16; xx++) {
                                if (xx < 0 || xx >= 128) continue;
                                boolean mortar = yy == y || xx == x + shift;
                                int c = im.getRGB(xx, yy);
                                im.setRGB(xx, yy, mortar ? vary(0xBFB3A5, 8) : 0xFF000000
                                        | clamp((c >> 16 & 255) + tone) << 16
                                        | clamp((c >> 8 & 255) + tone) << 8 | clamp((c & 255) + tone));
                            }
                    }
            }
            Graphics2D g = im.createGraphics();
            g.setColor(new Color(0xE9E4DA));
            g.fillRect(0, 0, 128, 5);
            int left = door ? 26 : 30, top = door ? 24 : 28, width = 128 - 2 * left, height = door ? 104 : 72;
            g.setColor(new Color(0, 0, 0, 60));
            g.fillRect(left - 3, top - 8, width + 10, height + 10);
            g.setColor(new Color(0xF2EFE8));
            g.fillRect(left - 5, top - 5, width + 10, height + (door ? 5 : 10));
            if (!door) { g.setColor(new Color(0xCFC8BA)); g.fillRect(left - 9, top + height + 3, width + 18, 6); }
            g.dispose();
            for (int y = top; y < top + height; y++)
                for (int x = left; x < left + width; x++) {
                    int t = y - top, shine = ((x + y) % 70 < 14) ? 30 : 0;
                    int c = vary(0x2F4F6B, 3);
                    im.setRGB(x, y, 0xFE000000 | clamp((c >> 16 & 255) + shine + 60 - t) << 16
                            | clamp((c >> 8 & 255) + shine + 65 - t) << 8 | clamp((c & 255) + shine + 70 - t));
                }
            g = im.createGraphics();
            g.setColor(new Color(0xE9E4DA));
            g.fillRect(63, top, 3, height);
            g.fillRect(left, top + (door ? 22 : 24), width, 3);
            if (door) {
                g.setColor(new Color(0xB08D4A));
                g.fillRect(56, 78, 4, 18);
                g.fillRect(69, 78, 4, 18);
            }
            g.dispose();
            if (open) for (int y = 0; y < 128; y++) for (int x = 0; x < 128; x++) if ((im.getRGB(x, y) >>> 24) == 254) im.setRGB(x, y, 0);
            return new Texture(im);
        }

        static Texture roofTiles() {
            BufferedImage im = noisy(64, 0x8E4432, 10);
            for (int y = 0; y < 64; y++)
                for (int x = 0; x < 64; x++)
                    if (y % 8 == 0 || (x + (y / 8 % 2) * 4) % 8 == 0) im.setRGB(x, y, vary(0x5C2A20, 8));
            return new Texture(im);
        }

        static Texture sign(String text) {
            BufferedImage im = blank(512, 64);
            Graphics2D g = im.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setColor(new Color(0x16243D));
            g.fillRect(0, 0, 512, 64);
            g.setColor(new Color(0xD9B65C));
            g.setStroke(new BasicStroke(4));
            g.drawRect(3, 3, 505, 57);
            int size = 40;
            do g.setFont(new Font("Serif", Font.BOLD, size--));
            while (g.getFontMetrics().stringWidth(text.toUpperCase()) > 480);
            g.setColor(Color.WHITE);
            g.drawString(text.toUpperCase(), 256 - g.getFontMetrics().stringWidth(text.toUpperCase()) / 2, 46);
            g.dispose();
            return new Texture(im);
        }

        static Texture tree() {
            BufferedImage im = blank(256, 256);
            Graphics2D g = im.createGraphics();
            g.setColor(new Color(0x5A3F2A));
            g.fillPolygon(new int[]{116, 123, 133, 142}, new int[]{256, 120, 120, 256}, 4);
            g.setStroke(new BasicStroke(6));
            g.drawLine(127, 170, 75, 105);
            g.drawLine(130, 155, 185, 90);
            for (int i = 0; i < 1400; i++) {
                double a = R.nextDouble() * Math.PI * 2, r = Math.sqrt(R.nextDouble());
                int x = (int) (128 + Math.cos(a) * r * 112), y = (int) (92 + Math.sin(a) * r * 82);
                int light = (int) ((150 - y) * 0.45 + (128 - x) * 0.12);
                g.setColor(new Color(clamp(48 + light / 2 + R.nextInt(18)),
                        clamp(98 + light + R.nextInt(24)), clamp(34 + light / 4)));
                g.fillOval(x - 7, y - 5, 8 + R.nextInt(9), 6 + R.nextInt(7));
            }
            g.dispose();
            return new Texture(im);
        }

        static Texture palm() {
            BufferedImage im = blank(256, 256);
            Graphics2D g = im.createGraphics();
            for (int y = 70; y < 256; y += 9) {             // ringed trunk
                int bend = (int) (Math.sin((256 - y) / 90.0) * 12);
                g.setColor(new Color(y % 18 < 9 ? 0x8A6A45 : 0x765836));
                g.fillRect(120 + bend, y, 14, 10);
            }
            g.setStroke(new BasicStroke(5, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
            for (int f = 0; f < 11; f++) {                  // drooping fronds
                double a = Math.PI * (-0.1 + f * 0.12), len = 85 + R.nextInt(25);
                for (int k = 1; k <= 24; k++) {
                    double t = k / 24.0, px = 132 + Math.cos(a) * len * t;
                    double py = 72 - Math.sin(a) * len * t * 0.7 + t * t * 55;
                    g.setColor(new Color(vary(f % 2 == 0 ? 0x3F7F32 : 0x559A3A, 10)));
                    int leaf = (int) (22 * (1 - t)) + 5;
                    g.drawLine((int) px, (int) py, (int) px - leaf / 2, (int) py + leaf);
                    g.drawLine((int) px, (int) py, (int) px + leaf / 2, (int) py + leaf);
                }
            }
            g.dispose();
            return new Texture(im);
        }

        static Texture person(Color shirt, boolean step) {
            BufferedImage im = blank(64, 128);
            Graphics2D g = im.createGraphics();
            g.setColor(new Color(0x2B3445));
            g.setStroke(new BasicStroke(10, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
            g.drawLine(27, 76, step ? 16 : 25, 121);
            g.drawLine(37, 76, step ? 48 : 39, 121);
            g.setColor(shirt);
            g.fillRoundRect(18, 32, 28, 50, 14, 14);
            g.setStroke(new BasicStroke(7, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
            g.drawLine(19, 40, step ? 9 : 14, 74);
            g.drawLine(45, 40, step ? 55 : 50, 74);
            g.setColor(new Color(0xB98261));
            g.fillOval(21, 6, 22, 27);
            g.setColor(new Color(0x1E1612));
            g.fillArc(20, 4, 24, 22, 0, 180);
            g.dispose();
            return new Texture(im);
        }

        /** Resting or pecking campus bird sprite (64x48). */
        static Texture bird(Color body, Color wing, Color beak, boolean peck) {
            BufferedImage im = blank(64, 48);
            Graphics2D g = im.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

            // Soft shadow on the grass/surface
            g.setColor(new Color(0, 0, 0, 75));
            g.fillOval(14, 38, 36, 8);

            // Tail feathers
            g.setColor(wing.darker());
            g.fillPolygon(new int[]{38, 56, 50}, new int[]{26, 20, 32}, 3);

            // Bird body
            g.setColor(body);
            g.fillOval(18, 16, 28, 20);

            // Folded wing
            g.setColor(wing);
            g.fillOval(24, 18, 18, 13);

            // Head & Beak
            if (peck) {
                g.setColor(body);
                g.fillOval(10, 25, 14, 14);
                g.setColor(beak);
                g.fillPolygon(new int[]{12, 4, 12}, new int[]{32, 37, 36}, 3);
                g.setColor(Color.BLACK);
                g.fillOval(14, 29, 3, 3);
            } else {
                g.setColor(body);
                g.fillOval(12, 8, 14, 14);
                g.setColor(beak);
                g.fillPolygon(new int[]{13, 5, 13}, new int[]{13, 16, 17}, 3);
                g.setColor(Color.BLACK);
                g.fillOval(17, 12, 3, 3);
                g.setColor(Color.WHITE);
                g.fillOval(18, 12, 1, 1);
            }

            // Feet
            g.setColor(new Color(0xD86850));
            g.setStroke(new BasicStroke(2));
            g.drawLine(28, 35, 26, 41);
            g.drawLine(34, 35, 34, 41);

            g.dispose();
            return new Texture(im);
        }
    }

    static int clamp(int v) { return v < 0 ? 0 : Math.min(v, 255); }
    static double clamp01(double v) { return v < 0 ? 0 : Math.min(v, 1); }

    static int mix(int a, int b, double t) {
        int k = (int) (t * 256);
        int rb = ((a & 0xFF00FF) * (256 - k) + (b & 0xFF00FF) * k) >>> 8 & 0xFF00FF;
        int g = ((a & 0x00FF00) * (256 - k) + (b & 0x00FF00) * k) >>> 8 & 0x00FF00;
        return rb | g;
    }

    static int lit(int c, int r, int g, int b) {
        return Math.min(255, (c >> 16 & 255) * r >> 8) << 16
                | Math.min(255, (c >> 8 & 255) * g >> 8) << 8 | Math.min(255, (c & 255) * b >> 8);
    }

    // =====================================================================
    //  Scene geometry
    // =====================================================================
    /** A textured polygon: each vertex is {x, y, z, u, v}. */
    static class Face {
        final double[][] v;
        final Texture tex;
        final double nx, ny, nz;
        final double texelsPerMetre;
        final boolean glow;

        Face(Texture tex, double texelsPerMetre, boolean glow, double[]... v) {
            this.tex = tex; this.v = v; this.glow = glow; this.texelsPerMetre = texelsPerMetre;
            double ax = v[1][0] - v[0][0], ay = v[1][1] - v[0][1], az = v[1][2] - v[0][2];
            double bx = v[2][0] - v[0][0], by = v[2][1] - v[0][1], bz = v[2][2] - v[0][2];
            double x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
            double len = Math.max(1e-9, Math.sqrt(x * x + y * y + z * z));
            nx = x / len; ny = y / len; nz = z / len;
        }
    }

    /** A person who walks back and forth, and stops to talk when you come close. */
    static class Walker {
        final double x1, z1, x2, z2;
        final Texture a, b;
        final String name;
        final String[] comments;
        double x, z;
        double floorY = 0;                 // height of the floor the person stands on
        double clock;
        boolean talking;
        private int nextComment = 0;
        String comment = "";
        String reply = "";
        boolean unspoken;

        Walker(double x1, double z1, double x2, double z2, double phase, Color shirt,
               String name, String... comments) {
            this.x1 = x1; this.z1 = z1; this.x2 = x2; this.z2 = z2;
            this.name = name; this.comments = comments;
            a = Textures.person(shirt, false);
            b = Textures.person(shirt, true);
            clock = phase;
            walk(0);
        }

        void walk(double dt) {
            clock += dt;
            double len = Math.hypot(x2 - x1, z2 - z1);
            double s = (clock * 1.2) % (2 * len);
            double k = (s > len ? 2 * len - s : s) / len;
            x = x1 + (x2 - x1) * k;
            z = z1 + (z2 - z1) * k;
        }

        void hear(String text) {
            reply = text;
            comment = answer(text, name);
            unspoken = true;
        }

        static String answer(String text, String name) {
            String t = text.toLowerCase(Locale.ROOT);
            String[] keywords = {                              // same order as BUILDINGS
                "green building|green",
                "a *-? *block|computer|lab|coding",
                "college shop|shop|store|stationery",
                "b *-? *block",
                "c *-? *block|main block|admission|office|principal",
                "gate|entrance|highway",
                "outside|front gate|nh-48|nh48",
                "meet|meet-up|meetup|hangout|gazebo|pergola",
                "resting|plaza|round hut|hut",
                "steve jobs|jobs|tech centre|tech center",
                "mess|dining|lunch|girls",
                "sculpture|statue|astronaut|spaceman|science"
            };
            for (int i = 0; i < keywords.length && i < BUILDINGS.size(); i++) {
                if (!has(t, "(" + keywords[i] + ")s?")) continue;
                Building b = BUILDINGS.get(i);
                String ns = b.z > 10 ? "north" : b.z < -10 ? "south" : "";
                String ew = b.x > 10 ? "east" : b.x < -10 ? "west" : "";
                String side = ns.isEmpty() || ew.isEmpty() ? ns + ew : ns + "-" + ew;
                return "The " + b.name + " is on the " + side + " side of campus. Timings: " + b.hours + ". " + b.info;
            }

            // Sit / Stand question
            if (has(t, "sit|stand|seat|bench|rest|chair")) {
                return "You can sit down anywhere with 'C' or the 'Sit Down' button! Walk close to any bench or meet-up seat to take a seat.";
            }

            // Birds question
            if (has(t, "bird|birds|pigeon|pigeons|sparrow|sparrows|dove|doves")) {
                return "Look around the lawns and the roadside trees! You'll find resting pigeons, sparrows, and doves pecking peacefully at the grass.";
            }

            // Footsteps / Grass question
            if (has(t, "footstep|footsteps|grass|sound|walk|step")) {
                return "Listen closely as you walk! Stepping onto the green grass makes a soft rustling crunch, different from the hard stone paths.";
            }

            if (has(t, "river|bypass|back wall|riverside")) {
                return "The east side of the campus is open green land now, with no wall or road behind it. Walk east past the C-Block to see it.";
            }

            // Highway / Lake / Surroundings question
            if (has(t, "lake|chembarambakkam|nh48|highway|bus|kuthambakkam|outside")) {
                return "Outside our Main Gate is the Chennai-Bengaluru Highway (NH-48) with yellow RIT college buses, and to the east of the campus lies open green land!";
            }

            if (has(t, "thanks?|thank (you|u)|thx|thnx|thanx|tnx|tq|ty|tysm")) return "You're welcome!";
            if (has(t, "bye+|goodbye|see (you|ya|u)|cya|good night|gn")) return "Bye! Enjoy the rest of your tour.";
            if (has(t, "(your|ur) name|who (are|r) (you|u)")) return "I'm " + name + ". Nice to meet you!";
            if (has(t, "how (are|r) (you|u)|hru|wass?up|sup")) return "I'm doing well, thank you!";
            if (has(t, "hi+|hey+|hello+|hlo|helo|yo|gm|good (morning|afternoon|evening)"))
                return "Hello! Nice to see you.";
            if (has(t, "sorry|sry")) return "No problem at all!";

            String word = t.replaceAll("[^a-z ]", "").trim();
            if (word.matches("y|ya+|yah|yes+|yea+h*|yep|yup")) return "Great!";
            if (word.matches("no+|nope|nah")) return "Okay, no problem.";
            if (word.matches("ok+|okay|okey|k+|kk|sure|fine|alright")) return "Cool! Have a nice day.";
            if (word.matches("good|nice|cool|great|super|awesome|wow")) return "Glad you like it!";
            if (word.matches("h+m+|oh+")) return "Anything else you'd like to ask?";
            if (word.matches("lol|ha(ha)+|hehe")) return "Haha, that's fun!";
            if (word.matches("welcome|wc")) return "Thank you!";
            if (has(t, "where")) return "Looking for somewhere to relax? Try the meet-up spots next to the College Shop!";
            return "Sorry, I don't know about that. Try asking about the College Shop, the blocks, birds, the NH-48 highway, or how to sit!";
        }

        private static boolean has(String text, String pattern) {
            return Pattern.compile("\\b(" + pattern + ")\\b").matcher(text).find();
        }

        void update(double dt, double distance, boolean canTalk) {
            boolean near = canTalk && distance < (talking ? 9 : 7);
            if (near && !talking) {
                comment = comments[nextComment++ % comments.length];
                reply = "";
                unspoken = true;
            }
            talking = near;
            if (!talking) walk(dt);
        }
    }

    static class Scene {
        final List<Face> faces = new ArrayList<>();
        final List<double[]> trees = new ArrayList<>();
        final List<double[]> keepTrees = new ArrayList<>();      // trees that must survive the "keep trees out of buildings" clean-up
        final List<double[]> lamps = new ArrayList<>();
        final List<Walker> walkers = new ArrayList<>();
        final List<Seat> seats = new ArrayList<>();
        final List<Bird> birds = new ArrayList<>();        // Resting birds on grass & ledges
        final List<double[]> obstacles = new ArrayList<>();

        final Texture treeA = Textures.tree(), treeB = Textures.tree(), palm = Textures.palm();
        final Texture maroon = Textures.plain(0x8E2F2A, 7), compound = Textures.plain(0xE4D7B8, 7),
                sand = Textures.plain(0xC29A66, 14), white = Textures.plain(0xF2F2EE, 4);
        final Texture grass = Textures.grass(), redEarth = Textures.redEarth(),
                road = Textures.plain(0x55565A, 12), paving = Textures.paving(),
                line = Textures.plain(0xE8E4D0, 6), water = Textures.plain(0x4F93B8, 14),
                drop = Textures.plain(0xDDF2FF, 10);
        final Texture slats = Textures.slats(), glassPane = Textures.glassScreen();
        final Texture stone = Textures.plain(0xC9C3B6, 12), metal = Textures.plain(0x34383E, 5),
                wood = Textures.plain(0x8A5A32, 14), tiles = Textures.roofTiles(),
                concrete = Textures.plain(0x8D8B86, 9), lampGlass = Textures.plain(0xFFF0C0, 4);
        final Texture canopyRed = Textures.plain(0xC43828, 12), canopyBlue = Textures.plain(0x2863A0, 12),
                canopyGold = Textures.plain(0xD8A030, 12),
                steel = Textures.plain(0xC4C8CC, 6), orange = Textures.plain(0xE8751A, 8);
        final Texture solar = Textures.solarPanel(), busSide = Textures.collegeBus(false),
                busFront = Textures.collegeBus(true), busRoof = Textures.plain(0xF0BA32, 6),
                distantHall = Textures.plain(0xD8CEBE, 8), highwayCar = Textures.plain(0x3E5A78, 8);

        // Bird textures (resting & pecking poses)
        final Texture pigeonRest = Textures.bird(new Color(0x758292), new Color(0x505D6D), new Color(0xE89838), false);
        final Texture pigeonPeck = Textures.bird(new Color(0x758292), new Color(0x505D6D), new Color(0xE89838), true);
        final Texture sparrowRest = Textures.bird(new Color(0x8B5A36), new Color(0x5A351C), new Color(0x3A281A), false);
        final Texture sparrowPeck = Textures.bird(new Color(0x8B5A36), new Color(0x5A351C), new Color(0x3A281A), true);
        final Texture doveRest = Textures.bird(new Color(0xF4F6F8), new Color(0xD6DCE2), new Color(0xE88888), false);
        final Texture dovePeck = Textures.bird(new Color(0xF4F6F8), new Color(0xD6DCE2), new Color(0xE88888), true);

        Scene() {
            for (Building b : BUILDINGS) {
                if (!b.hangout && !b.name.equals("College Shop") && !b.name.equals("Green Building")) addBuilding(b);
                if (b.name.equals("Green Building")) addGreenBuilding(b);
                if (b.name.equals("College Shop")) addCollegeShop(b);
            }

            addGazebo(-15, 44);                     // meet-up 1, behind the College Shop
            addMeetUp(-15, 37.5, false);            // meet-up 2
            addMeetUp(-15, 51, true);               // meet-up 3, with an umbrella
            addRestingArea(-3.5, -33);
            addSculpture(SCULPT_X, SCULPT_Z);
            addLabsWalkway();
            addMainGate(-60);
            addCompoundWall(70);

            // Real RIT Kuthambakkam background landmarks & surroundings
            addCampusFlagAndMast(-12, 22);
            addHighwaySurroundings();
            addLakesideShoreAndGroves();
            addRiverside();

            // Populate resting birds in groups on the grass lawns & ledges
            addBirds();

            for (int i = -54; i <= 54; i += 12) {
                if (Math.abs(i) > 14 && Math.abs(Math.abs(i) - 36) > 8) {
                    addTree(i, 7.5); addTree(i, -7.5);
                }
                if (Math.abs(Math.abs(i) - 48) > 8) { addTree(i, 66); addTree(i, -66); }
                if (Math.abs(i + 3) > 10) addTree(-66, i + 3);
                if (Math.floorMod(i + 54, 36) == 0) addTree(66, i + 3);   // open view of the bypass road
            }

            for (int z = 12; z <= 36; z += 12) { addLamp(-5.2, z); addLamp(5.2, z); }
            for (int x = -48; x <= 32; x += 16)
                if (x != 0) addLamp(x, 5.2);
            addLamp(STATUE_X - 7, 5.2); addLamp(STATUE_X + 9, 5.2); addLamp(STATUE_X + 9, -5.2);

            for (double[] p : new double[][]{{-17, 15}, {17, 15}, {-19, -16}, {19, 32}, {-18, 37}, {19, -34},
                    {-17, -37}, {55, 8}, {-56, 8}, {-30, 10}, {30, -32}})
                addTree(p[0], p[1]);

            for (int s : new int[]{-1, 1}) {
                addBench(s * 10, 6);
                addBench(s * 10, -7);
                addBench(s * 28, 6);
                addBench(s * 28, -7);
            }
            addBench(-6.5, 14);
            addBench(6.5, 14);

            Color[] shirts = {new Color(0xC8463C), new Color(0x2F6FBF), new Color(0xE0B22E),
                    new Color(0x3E8E5A), new Color(0x7B52A8), new Color(0xEDEDED)};
            double[][] routes = {{-50, -2.5, -8, -2.5}, {8, 2.5, 36, 2.5}, {2.8, 8, 2.8, 36}, {-36, 4, -36, 11},
                    {20, -5, 36, -5}, {-26, -5, -12, -5}};

            String[][] talk = {
                {"Priya", "Hi! Welcome to RIT, Kuthambakkam.",
                          "Walk east past the C-Block, the land is wide open there!"},
                {"Rahul", "Hello! The C-Block is the huge seven-floor building in the centre of the campus.",
                          "Our college buses pull in right from the Chennai-Bengaluru NH-48 highway outside the gate."},
                {"Anita", "Looking for the College Shop? It is between the Green Building and the B-Block.",
                          "The Main Gate opens directly onto the Kuthambakkam highway stretch."},
                {"Karan", "The resting spots behind the College Shop are great for a chat.",
                          "Notice the solar panels on the academic rooftops, and the steel astronaut at the end of the east road!"},
                {"Meera", "I'm heading to the A-Block.",
                          "The Green Building is the four-floor building on your left as you come in."},
                {"Arjun", "Welcome to our campus! Enjoy your tour.",
                          "Rest on the benches near the meet-up spots."}};

            for (int i = 0; i < routes.length; i++)
                walkers.add(new Walker(routes[i][0], routes[i][1], routes[i][2], routes[i][3], i * 7.3, shirts[i],
                        talk[i][0], Arrays.copyOfRange(talk[i], 1, talk[i].length)));

            // keep trees, birds and benches out of the new buildings
            trees.removeIf(t -> insideAnyBuilding(t[0], t[1], 3.0));
            trees.removeIf(t -> onPath(t[0], t[1], PATH_HALF + 2.5));
            trees.removeIf(t -> Math.abs(t[0] - 24) < 9.5 && t[1] > -52 && t[1] < -16);       // clear approach to the C-Block entrance
            trees.addAll(keepTrees);
            double run = 0;                                    // lamps along the curved path
            for (int i = 1; i < PATH.length; i++) {
                run += Math.hypot(PATH[i][0] - PATH[i - 1][0], PATH[i][1] - PATH[i - 1][1]);
                if (run > 15 && PATH[i][1] > 62) { addLamp(PATH[i][0], PATH[i][1] + 3.0); run = 0; }
            }
            birds.removeIf(b -> insideAnyBuilding(b.x, b.z, 2.0));
            birds.removeIf(b -> Math.abs(b.z) > 6 && b.z < 40 && b.x > -62 && b.x < 66);   // old lawn spots; a few remain on the roads' edges
            seats.removeIf(sx -> sx.name.equals("Campus Bench") && insideAnyBuilding(sx.x, sx.z, 1.0));
        }

        private static boolean insideAnyBuilding(double x, double z, double margin) {
            for (Building b : BUILDINGS)
                if ((!b.hangout || b.name.equals("Meet-up Spots") || b.name.equals("Astronaut Sculpture")) && Math.abs(x - b.x) < b.w / 2 + margin && Math.abs(z - b.z) < b.d / 2 + margin) return true;
            return false;
        }

        /** Tall concrete overhead water tank typical of Chennai engineering campuses. */
        private void addOverheadWaterTank(double cx, double cz) {
            for (double dx : new double[]{-1.5, 1.5}) {
                for (double dz : new double[]{-1.5, 1.5}) {
                    box(concrete, cx + dx - 0.25, cz + dz - 0.25, cx + dx + 0.25, cz + dz + 0.25, 0, 12.5, false);
                }
            }
            // Cross-bracing rings
            for (double y : new double[]{4.2, 8.4}) {
                box(concrete, cx - 1.7, cz - 1.7, cx + 1.7, cz + 1.7, y, y + 0.35, false);
            }
            // Cylindrical-style tank drum with RIT maroon band
            ringAt(compound, cx, cz, 2.7, 12.5, 15.2);
            ringAt(maroon, cx, cz, 2.76, 15.2, 16.0);
            discAt(concrete, cx, cz, 2.8, 16.0);
            box(lampGlass, cx - 0.2, cz - 0.2, cx + 0.2, cz + 0.2, 16.0, 16.6, true);
            obstacles.add(new double[]{cx, cz, 2.5});
        }

        /** Campus flagpole / landmark pillar near the central plaza. */
        private void addCampusFlagAndMast(double cx, double cz) {
            box(stone, cx - 1.0, cz - 1.0, cx + 1.0, cz + 1.0, 0, 0.45, false);
            box(maroon, cx - 0.55, cz - 0.55, cx + 0.55, cz + 0.55, 0.45, 0.9, false);
            box(metal, cx - 0.06, cz - 0.06, cx + 0.06, cz + 0.06, 0.9, 8.2, false);
            box(lampGlass, cx - 0.14, cz - 0.14, cx + 0.14, cz + 0.14, 8.2, 8.45, true);
            obstacles.add(new double[]{cx, cz, 1.3});
        }

        /** Yellow & maroon RIT college buses parked in the west campus bus bay. */
        private void addParkedCollegeBuses() {
            for (int i = 0; i < 3; i++) {
                double bx = -50 + i * 5.2, bz = -43;
                addBusMesh(bx, bz, 2.4, 7.6, true);
                obstacles.add(new double[]{bx, bz, 3.0});
            }
        }

        private void addBusMesh(double cx, double cz, double w, double len, boolean northFacing) {
            double x1 = cx - w / 2, x2 = cx + w / 2, z1 = cz - len / 2, z2 = cz + len / 2;
            double y0 = 0.35, y1 = 2.85;
            wall(busSide, x1, z1, x1, z2, y0, y1, len, y1 - y0, false);
            wall(busSide, x2, z2, x2, z1, y0, y1, len, y1 - y0, false);
            wall(northFacing ? busFront : busSide, x2, z1, x1, z1, y0, y1, w, y1 - y0, false);
            wall(northFacing ? busSide : busFront, x1, z2, x2, z2, y0, y1, w, y1 - y0, false);
            flat(busRoof, x1, z1, x2, z2, y1);
            // Wheels
            for (double wz : new double[]{cz - len * 0.3, cz + len * 0.3}) {
                box(metal, x1 - 0.05, wz - 0.42, x1 + 0.3, wz + 0.42, 0, 0.72, false);
                box(metal, x2 - 0.3, wz - 0.42, x2 + 0.05, wz + 0.42, 0, 0.72, false);
            }
        }

        /** NH-48 Chennai-Bengaluru Highway median, lamps, trees, bus shelter, and distant EVP Film City / Kuthambakkam skyline. */
        private void addHighwaySurroundings() {
            // NH-48 concrete divider & streetlamps along x = -83 (leave pedestrian opening at z = -5..5 in front of Main Gate)
            for (int z = -70; z <= 70; z += 18) {
                if (Math.abs(z) > 6) {
                    box(concrete, -83.4, z - 8.5, -82.6, z + 8.5, 0, 0.65, false);
                }
                // Dual-arm highway lamp
                box(metal, -83.1, z - 0.1, -82.9, z + 0.1, 0.65, 6.4, false);
                box(metal, -84.6, z - 0.08, -81.4, z + 0.08, 6.2, 6.4, false);
                box(lampGlass, -84.7, z - 0.25, -84.1, z + 0.25, 5.95, 6.2, true);
                box(lampGlass, -81.9, z - 0.25, -81.3, z + 0.25, 5.95, 6.2, true);
            }

            // RIT Highway Bus Stop Shelter right outside the Main Gate on NH-48
            double bsX = -72.2, bsZ = 10.5;
            box(concrete, bsX - 1.2, bsZ - 2.6, bsX + 1.2, bsZ + 2.6, 0, 0.15, false);
            box(maroon, bsX + 0.9, bsZ - 2.4, bsX + 1.15, bsZ + 2.4, 0.15, 2.5, false);
            box(maroon, bsX - 1.2, bsZ - 2.6, bsX + 1.2, bsZ + 2.6, 2.5, 2.75, false);
            box(wood, bsX - 0.1, bsZ - 1.8, bsX + 0.65, bsZ + 1.8, 0.45, 0.58, false);
            seats.add(new Seat("RIT Gate Bus Stop Bench", bsX + 0.2, 0.58, bsZ, -Math.PI / 2));
            obstacles.add(new double[]{bsX + 1.0, bsZ, 1.3});

            // Coconut palms and avenue trees lining NH-48 & Kuthambakkam road edge
            for (int z = -72; z <= 72; z += 14) {
                if (Math.abs(z) > 12) {
                    addTree(-72.5, z);
                }
                addTree(-97, z + 4);
                addTree(-112, z - 3);
            }

            // Distant Kuthambakkam / EVP Film City structures across NH-48
            box(distantHall, -135, -34, -118, -8, 0, 11.5, false);
            box(maroon, -135.2, -34.2, -117.8, -7.8, 11.5, 12.6, false);
            box(distantHall, -138, 14, -120, 44, 0, 9.5, false);
            box(compound, -122, -62, -108, -46, 0, 7.2, false);
            // Distant telecom / power tower west of NH-48
            box(metal, -128, 54, -126.5, 55.5, 0, 22, false);
            box(lampGlass, -127.6, 54.4, -126.9, 55.1, 22, 22.8, true);
        }

        /** Outer coconut palm groves & lush trees along Chembarambakkam Lake and north/south perimeters. */
        private void addLakesideShoreAndGroves() {
            // East lakeside palm grove along the Chembarambakkam shore
            for (int z = -72; z <= 72; z += 11) {
                double shore = Renderer.lakeShoreX(z);
                addTree(shore - 5.5, z);
                if (Math.abs(z) % 22 < 11) addTree(shore - 9.5, z + 4.5);
            }
            // Outer north & south Kuthambakkam coconut & neem groves
            for (int x = -65; x <= 68; x += 15) {
                if (Math.abs(x - HOSTEL_X) > 22) addTree(x, 79);
                if (Math.abs(x + 6 - HOSTEL_X) > 22) addTree(x + 6, 94);
                addTree(x, -79);
                addTree(x - 5, -93);
            }
            // Distant north-east / south-east village & industrial corridor silhouettes
            box(distantHall, 26, 108, 48, 122, 0, 8.5, false);
            box(compound, -44, 110, -24, 124, 0, 7.8, false);
            box(distantHall, -36, -122, -12, -108, 0, 8.2, false);
        }

        /** Places resting birds in natural clusters across campus lawns. */
        private void addBirds() {
            // Front lawns directly visible in player's field of view at spawn (camX=0, camZ=-18, facing +Z):
            birds.add(new Bird(-6.5, 0, -15.0, 2, 1.05));
            birds.add(new Bird(-7.2, 0, -13.5, 0, 1.0));
            birds.add(new Bird(-6.0, 0, -11.5, 1, 0.85));
            birds.add(new Bird(6.8, 0, -14.8, 0, 0.95));
            birds.add(new Bird(7.4, 0, -13.2, 1, 0.82));
            birds.add(new Bird(6.2, 0, -10.5, 2, 1.0));

            // Flock of pigeons and a white dove resting on the lawn near the central fountain
            birds.add(new Bird(-2.4, 0, 3.6, 0, 1.0));
            birds.add(new Bird(-3.1, 0, 4.3, 0, 0.95));
            birds.add(new Bird(-1.8, 0, 4.9, 2, 1.05));
            birds.add(new Bird(3.2, 0, -2.8, 1, 0.85));
            birds.add(new Bird(3.9, 0, -3.4, 1, 0.8));

            // Bird resting on stone fountain rim
            birds.add(new Bird(3.9, 0.8, 1.4, 0, 0.95));

            // Sparrows resting on the lawn around the Student Gazebo
            birds.add(new Bird(-15.2, 0, 7.5, 1, 0.85));
            birds.add(new Bird(-16.0, 0, 8.8, 1, 0.8));
            birds.add(new Bird(-24.5, 0, 12.0, 0, 1.0));

            // Doves and sparrows in the tranquil Zen Garden
            birds.add(new Bird(20.8, 0, 35.8, 2, 1.0));
            birds.add(new Bird(24.2, 0, 36.4, 1, 0.82));
            birds.add(new Bird(22.6, 0, 41.2, 2, 0.95));

            // Pigeons near the Canteen patio lawn looking for crumbs
            birds.add(new Bird(21.2, 0, -27.2, 0, 1.05));
            birds.add(new Bird(22.5, 0, -26.5, 0, 0.92));
            birds.add(new Bird(16.5, 0, -18.2, 1, 0.82));

            // Resting birds on the Amphitheatre lawn
            birds.add(new Bird(-16.5, 0, -44.2, 1, 0.85));
            birds.add(new Bird(-27.8, 0, -41.5, 0, 0.98));
        }

        private void addTree(double x, double z) {
            trees.add(new double[]{x, z, 5.2 + Math.abs(Math.sin(x * 3.1 + z)) * 2});
        }

        private void wall(Texture t, double x1, double z1, double x2, double z2, double y1, double y2,
                          double uSize, double vSize, boolean glow) {
            double u = Math.hypot(x2 - x1, z2 - z1) / uSize, vTop = -y2 / vSize, vBot = -y1 / vSize;
            faces.add(new Face(t, t.w[0] / uSize, glow,
                    new double[]{x1, y1, z1, 0, vBot}, new double[]{x2, y1, z2, u, vBot},
                    new double[]{x2, y2, z2, u, vTop}, new double[]{x1, y2, z1, 0, vTop}));
        }

        private void flat(Texture t, double x1, double z1, double x2, double z2, double y) {
            faces.add(new Face(t, 16, false,
                    new double[]{x1, y, z1, 0, 0}, new double[]{x1, y, z2, 0, (z2 - z1) / 4},
                    new double[]{x2, y, z2, (x2 - x1) / 4, (z2 - z1) / 4}, new double[]{x2, y, z1, (x2 - x1) / 4, 0}));
        }

        private void box(Texture t, double x1, double z1, double x2, double z2, double y1, double y2, boolean glow) {
            wall(t, x1, z1, x2, z1, y1, y2, 2, 2, glow);
            wall(t, x2, z1, x2, z2, y1, y2, 2, 2, glow);
            wall(t, x2, z2, x1, z2, y1, y2, 2, 2, glow);
            wall(t, x1, z2, x1, z1, y1, y2, 2, 2, glow);
            flat(t, x1, z1, x2, z2, y2);
        }

        private void ring(Texture t, double radius, double y1, double y2) {
            for (int i = 0; i < 16; i++) {
                double a = i * Math.PI / 8, b = (i + 1) * Math.PI / 8;
                wall(t, Math.cos(a) * radius, Math.sin(a) * radius, Math.cos(b) * radius, Math.sin(b) * radius,
                        y1, y2, 2, 2, false);
            }
        }

        private void disc(Texture t, double radius, double y) {
            double[][] v = new double[16][];
            for (int i = 0; i < 16; i++) {
                double a = i * Math.PI / 8, x = Math.cos(a) * radius, z = Math.sin(a) * radius;
                v[i] = new double[]{x, y, z, x / 3, z / 3};
            }
            faces.add(new Face(t, 21, false, v));
        }

        private void ringAt(Texture t, double cx, double cz, double radius, double y1, double y2) {
            for (int i = 0; i < 16; i++) {
                double a = i * Math.PI / 8, b = (i + 1) * Math.PI / 8;
                wall(t, cx + Math.cos(a) * radius, cz + Math.sin(a) * radius,
                        cx + Math.cos(b) * radius, cz + Math.sin(b) * radius, y1, y2, 2, 2, false);
            }
        }

        private void discAt(Texture t, double cx, double cz, double radius, double y) {
            double[][] v = new double[16][];
            for (int i = 0; i < 16; i++) {
                double a = i * Math.PI / 8, x = cx + Math.cos(a) * radius, z = cz + Math.sin(a) * radius;
                v[i] = new double[]{x, y, z, (x - cx) / 3, (z - cz) / 3};
            }
            faces.add(new Face(t, 21, false, v));
        }

        private void addBuilding(Building b) {
            double x1 = b.x - b.w / 2, x2 = b.x + b.w / 2, z1 = b.z - b.d / 2, z2 = b.z + b.d / 2;
            Texture facade = Textures.facade(b.wall, b.brick, false);
            double[][] sides = {{x1, z1, x2, z1}, {x2, z1, x2, z2}, {x2, z2, x1, z2}, {x1, z2, x1, z1}};
            for (double[] s : sides) {
                double len = Math.hypot(s[2] - s[0], s[3] - s[1]);
                wall(facade, s[0], s[1], s[2], s[3], 0, b.h, len / Math.max(1, Math.round(len / 3.2)), 3.2, false);
            }
            box(concrete, x1 - 0.15, z1 - 0.15, x2 + 0.15, z2 + 0.15, 0, 0.45, false);

            if (b.pitched) {
                double o = 0.8, rise = Math.min(b.w, b.d) * 0.28, y = b.h, top = y + rise;
                double a = x1 - o, c = x2 + o, e = z1 - o, f = z2 + o;
                double r1 = a + (f - e) / 2, r2 = c - (f - e) / 2;
                if (r1 > r2) r1 = r2 = b.x;
                faces.add(new Face(tiles, 32, false, new double[]{a, y, e, 0, 8}, new double[]{c, y, e, (c - a) / 2, 8},
                        new double[]{r2, top, b.z, (r2 - a) / 2, 0}, new double[]{r1, top, b.z, (r1 - a) / 2, 0}));
                faces.add(new Face(tiles, 32, false, new double[]{c, y, f, 0, 8}, new double[]{a, y, f, (c - a) / 2, 8},
                        new double[]{r1, top, b.z, (c - r1) / 2, 0}, new double[]{r2, top, b.z, (c - r2) / 2, 0}));
                faces.add(new Face(tiles, 32, false, new double[]{c, y, e, 0, 8}, new double[]{c, y, f, (f - e) / 2, 8},
                        new double[]{r2, top, b.z, (f - e) / 4, 0}));
                faces.add(new Face(tiles, 32, false, new double[]{a, y, f, 0, 8}, new double[]{a, y, e, (f - e) / 2, 8},
                        new double[]{r1, top, b.z, (f - e) / 4, 0}));
                box(stone, a, e, c, e + 0.3, y - 0.25, y, false);
                box(stone, a, f - 0.3, c, f, y - 0.25, y, false);
            } else {
                flat(concrete, x1, z1, x2, z2, b.h);
                box(maroon, x1 - 0.3, z1 - 0.3, x2 + 0.3, z1 + 0.1, b.h - 0.1, b.h + 0.8, false);
                box(maroon, x1 - 0.3, z2 - 0.1, x2 + 0.3, z2 + 0.3, b.h - 0.1, b.h + 0.8, false);
                box(maroon, x1 - 0.3, z1 + 0.1, x1 + 0.1, z2 - 0.1, b.h - 0.1, b.h + 0.8, false);
                box(maroon, x2 - 0.1, z1 + 0.1, x2 + 0.3, z2 - 0.1, b.h - 0.1, b.h + 0.8, false);
                box(metal, b.x - 3, b.z - 1.5, b.x - 0.5, b.z + 1, b.h, b.h + 1.6, false);

                // Rooftop solar panel arrays on larger academic blocks
                if (b.w >= 16 && b.h >= 9.0) {
                    for (double sx = x1 + 2.5; sx <= x2 - 4.5; sx += 4.2) {
                        faces.add(new Face(solar, 16, false,
                                new double[]{sx, b.h + 0.2, b.z + 1.2, 0, 0.999},
                                new double[]{sx + 3.0, b.h + 0.2, b.z + 1.2, 0.999, 0.999},
                                new double[]{sx + 3.0, b.h + 1.0, b.z + 3.4, 0.999, 0},
                                new double[]{sx, b.h + 1.0, b.z + 3.4, 0, 0}));
                    }
                }
            }

            double dir = b.z > 0 ? -1 : 1, front = b.z + dir * b.d / 2;
            double zd = front + dir * 0.06, hw = 1.8;
            wall(Textures.facade(b.wall, b.brick, true), b.x + dir * hw, zd, b.x - dir * hw, zd, 0.45, 3.45,
                    hw * 2, 3.0, false);
            Face door = faces.get(faces.size() - 1);
            door.v[0][4] = door.v[1][4] = 1;
            door.v[2][4] = door.v[3][4] = 0;

            double porch = front + dir * 2.6, pw = b.w > 25 ? 7 : 3.6;
            box(stone, b.x - pw, Math.min(front, porch + dir * 0.4), b.x + pw, Math.max(front, porch + dir * 0.4),
                    3.7, 4.15, false);
            for (double px = -pw + 0.4; px <= pw - 0.3; px += (pw - 0.4) * 2 / (pw > 5 ? 5 : 1))
                if (Math.abs(px) > 1.5) box(stone, b.x + px - 0.22, porch - 0.22, b.x + px + 0.22, porch + 0.22,
                        0, 3.7, false);
            for (int i = 0; i < 2; i++) {
                double reach = front + dir * (3.4 - i * 0.8);
                box(concrete, b.x - pw, Math.min(front, reach), b.x + pw, Math.max(front, reach),
                        i * 0.15, (i + 1) * 0.15, false);
            }
            double sz = porch + dir * 0.46, sw = Math.max(3.6, Math.min(pw, 5));
            Texture sign = Textures.sign(b.name);
            faces.add(new Face(sign, 512 / (sw * 2), false,
                    new double[]{b.x + dir * sw, 4.15, sz, 0, 0.999}, new double[]{b.x - dir * sw, 4.15, sz, 0.999, 0.999},
                    new double[]{b.x - dir * sw, 4.15 + sw / 4, sz, 0.999, 0}, new double[]{b.x + dir * sw, 4.15 + sw / 4, sz, 0, 0}));
        }


        // ------------------------------------------------------------------------------------------------
        //  Green Building: four enterable floors
        // ------------------------------------------------------------------------------------------------
        private void panel(Texture t, double x1, double z1, double x2, double z2, double y1, double y2) {
            double len = Math.hypot(x2 - x1, z2 - z1);
            faces.add(new Face(t, t.w[0] / Math.max(0.5, len), false,
                    new double[]{x1, y1, z1, 0, 0.999}, new double[]{x2, y1, z2, 0.999, 0.999},
                    new double[]{x2, y2, z2, 0.999, 0}, new double[]{x1, y2, z1, 0, 0}));
        }

        private void obs(double x, double z, double r, int level) { obstacles.add(new double[]{x, z, r, level}); }

        /** Student desk 1.8 m wide facing north, with two chairs and optionally two monitors. */
        private void gbDesk(double x, double z, int level, boolean monitors) {
            double y = gbFloorY(level);
            box(wood, x - 0.9, z - 0.3, x + 0.9, z + 0.3, y + 0.72, y + 0.77, false);
            box(metal, x - 0.88, z - 0.28, x - 0.82, z + 0.28, y, y + 0.72, false);
            box(metal, x + 0.82, z - 0.28, x + 0.88, z + 0.28, y, y + 0.72, false);
            for (double cx : new double[]{-0.45, 0.45}) {
                box(canopyBlue, x + cx - 0.21, z - 0.9, x + cx + 0.21, z - 0.5, y + 0.43, y + 0.48, false);
                box(canopyBlue, x + cx - 0.21, z - 0.92, x + cx + 0.21, z - 0.88, y + 0.48, y + 0.85, false);
                box(metal, x + cx - 0.03, z - 0.72, x + cx + 0.03, z - 0.66, y, y + 0.43, false);
                if (monitors) {
                    box(metal, x + cx - 0.2, z - 0.02, x + cx + 0.2, z + 0.1, y + 0.77, y + 1.17, false);
                    box(screenTex, x + cx - 0.17, z - 0.05, x + cx + 0.17, z - 0.02, y + 0.82, y + 1.13, false);
                    box(white, x + cx - 0.15, z - 0.28, x + cx + 0.15, z - 0.18, y + 0.77, y + 0.80, false);
                }
            }
            obs(x - 0.55, z - 0.3, 0.7, level);
            obs(x + 0.55, z - 0.3, 0.7, level);
        }

        private void gbBookcase(boolean alongZ, double fixed, double from, double to, int facing, int level) {
            double y = gbFloorY(level), d = 0.4;
            double a = facing > 0 ? fixed : fixed - d, c = facing > 0 ? fixed + d : fixed;
            if (alongZ) {
                box(wood, a, from, c, to, y, y + 2.0, false);
                double fx = facing > 0 ? c + 0.01 : a - 0.01;
                panel(books, fx, facing > 0 ? from : to, fx, facing > 0 ? to : from, y + 0.1, y + 1.95);
                for (double t = from + 0.5; t <= to; t += 1.0) obs((a + c) / 2 + facing * 0.2, t, 0.75, level);
            } else {
                box(wood, from, a, to, c, y, y + 2.0, false);
                double fz = facing > 0 ? c + 0.01 : a - 0.01;
                panel(books, facing > 0 ? to : from, fz, facing > 0 ? from : to, fz, y + 0.1, y + 1.95);
                for (double t = from + 0.5; t <= to; t += 1.0) obs(t, (a + c) / 2 + facing * 0.2, 0.75, level);
            }
        }

        private void gbRoom(int level, double rx, int kind) {
            double y = gbFloorY(level), cx = rx + 3.0, zb = GB_Z2 - 0.06;
            if ((level > 0 && kind != 3) || (level == 0 && kind != 0)) {          // free-standing whiteboard in front of the back wall (the windows stay clear at the sides)
                double hwid = level == 0 ? 1.5 : 1.2, bz = zb - 0.4;
                panel(boardTex, cx - hwid, bz, cx + hwid, bz, y + 0.85, y + 2.0);
                box(metal, cx - hwid - 0.04, bz - 0.04, cx - hwid, bz + 0.04, y, y + 2.04, false);
                box(metal, cx + hwid, bz - 0.04, cx + hwid + 0.04, bz + 0.04, y, y + 2.04, false);
                box(metal, cx - hwid, bz - 0.03, cx + hwid, bz + 0.03, y + 2.0, y + 2.04, false);
                box(metal, cx - hwid, bz - 0.03, cx + hwid, bz + 0.03, y + 0.81, y + 0.85, false);
            }
            for (double lz : new double[]{20.4, 24.6})
                for (double lx : new double[]{cx - 1.4, cx + 1.4})
                    box(lampGlass, lx - 0.7, lz - 0.12, lx + 0.7, lz + 0.12, y + 2.87, y + 2.95, true);
            if (level == 0 && kind == 0) {                                                 // admin office: desks with monitors, filing cabinets
                for (double dz : new double[]{20.8, 23.6}) for (double dx : new double[]{cx - 1.5, cx + 1.5}) gbDesk(dx, dz, level, true);
                for (double z = 23.2; z < 26.6; z += 0.7) { box(metal, rx + 0.1, z, rx + 0.6, z + 0.62, y, y + 1.35, false); obs(rx + 0.4, z + 0.3, 0.5, level); }
                double wx = rx + 5.94;                                                        // notice board on the wall shared with the seminar room
                panel(boardTex, wx, 21.8, wx, 24.6, y + 0.9, y + 2.0);
            } else if (level == 0) {                                                       // seminar room: rows of chairs facing a stage
                box(wood, cx - 2.6, zb - 1.0, cx + 2.6, zb, y, y + 0.25, false);
                for (double z = 19.8; z <= 23.9; z += 1.0)
                    for (double x = cx - 2.4; x <= cx + 2.45; x += 0.6) {
                        box(orange, x - 0.2, z - 0.2, x + 0.2, z + 0.2, y + 0.43, y + 0.48, false);
                        box(orange, x - 0.2, z - 0.24, x + 0.2, z - 0.2, y + 0.48, y + 0.85, false);
                        box(metal, x - 0.03, z - 0.03, x + 0.03, z + 0.03, y, y + 0.43, false);
                    }
            } else if (kind == 0 || kind == 1 || kind == 2) {                              // classroom / computer lab: 6 double desks
                double[] rows = kind == 2 ? new double[]{20.5, 22.3, 24.1} : new double[]{20.7, 22.5, 24.3};
                for (double dz : rows) for (double dx : new double[]{cx - 1.5, cx + 1.5}) gbDesk(dx, dz, level, kind == 2);
                box(wood, cx + 1.3, 25.4, cx + 2.7, 26.0, y + 0.72, y + 0.78, false);          // teacher's desk, beside the board
                box(metal, cx + 1.32, 25.42, cx + 1.38, 25.98, y, y + 0.72, false);
                box(metal, cx + 2.62, 25.42, cx + 2.68, 25.98, y, y + 0.72, false);
                obs(cx + 1.7, 25.7, 0.6, level); obs(cx + 2.3, 25.7, 0.6, level);
            } else if (rx < -45) {                                                         // library: shelves on three walls, reading tables
                gbBookcase(true, rx + 0.06, 19.0, 26.5, 1, level);
                gbBookcase(false, zb, rx + 0.6, rx + 5.4, -1, level);
                for (double tz : new double[]{21.2, 23.8}) {
                    box(wood, cx + 0.2, tz - 0.45, cx + 2.2, tz + 0.45, y + 0.72, y + 0.78, false);
                    box(metal, cx + 0.3, tz - 0.4, cx + 0.36, tz + 0.4, y, y + 0.72, false);
                    box(metal, cx + 2.04, tz - 0.4, cx + 2.1, tz + 0.4, y, y + 0.72, false);
                    for (double sx : new double[]{cx + 0.7, cx + 1.7}) for (double sz : new double[]{-0.75, 0.75}) {
                        box(canopyGold, sx - 0.2, tz + sz - 0.2, sx + 0.2, tz + sz + 0.2, y + 0.43, y + 0.48, false);
                        box(metal, sx - 0.03, tz + sz - 0.03, sx + 0.03, tz + sz + 0.03, y, y + 0.43, false);
                    }
                    obs(cx + 1.2, tz, 1.3, level);
                }
            } else {                                                                       // staff room: two desks, sofa, tea table
                for (double dz : new double[]{21.0, 23.2}) gbDesk(cx - 1.3, dz, level, true);
                box(canopyRed, cx + 1.2, 24.4, cx + 2.8, 25.4, y + 0.4, y + 0.5, false);
                box(canopyRed, cx + 1.2, 25.4, cx + 2.8, 25.8, y + 0.4, y + 1.0, false);
                box(wood, cx + 1.5, 22.8, cx + 2.5, 23.4, y + 0.4, y + 0.45, false);
                obs(cx + 2.0, 24.9, 1.0, level); obs(cx + 2.0, 23.1, 0.6, level);
                panel(boardTex, rx + 0.06, 21.8, rx + 0.06, 24.6, y + 0.9, y + 2.0);          // notice board on the wall shared with the library
            }
        }

        private Texture screenTex, boardTex, books;

        private void addGreenBuilding(Building b) {
            final double x1 = GB_X1, x2 = GB_X2, z1 = GB_Z1, z2 = GB_Z2, h = b.h, dx = GB_DOOR_X, hw = GB_DOOR_HW, in = 0.06;
            screenTex = Textures.plain(0x2D6BB5, 5);
            boardTex = Textures.board(0xF4F6F4, 0x4A6FA5);
            books = Textures.books();
            Texture outer = Textures.facade(b.wall, false, false, true), inner = Textures.interiorWall(0xF1EFE2);
            Texture paint = Textures.plain(0xF1EFE2, 4), ceil = Textures.plain(0xF8F7F0, 3), tile = Textures.plain(0xD6D0C0, 6),
                    boards = Textures.boards();
            Texture[] floorTex = {tile, boards, tile, boards};

            // outer walls (open windows) and the inner skin, aligned so the window openings line up
            double[][] sides = {{x1, z1, dx - hw, z1}, {dx + hw, z1, x2, z1}, {x2, z1, x2, z2}, {x2, z2, x1, z2}, {x1, z2, x1, z1}};
            double[][] shift = {{0, in}, {0, in}, {-in, 0}, {0, -in}, {in, 0}};
            for (int i = 0; i < sides.length; i++) {
                double[] sd = sides[i];
                double len = Math.hypot(sd[2] - sd[0], sd[3] - sd[1]), us = len / Math.max(1, Math.round(len / 3.2));
                wall(outer, sd[0], sd[1], sd[2], sd[3], 0, h, us, 3.2, false);
                wall(inner, sd[0] + shift[i][0], sd[1] + shift[i][1], sd[2] + shift[i][0], sd[3] + shift[i][1], 0, h, us, 3.2, false);
            }
            wall(outer, dx - hw, z1, dx + hw, z1, 3.0, h, 3.6, 3.2, false);                    // wall above the doorway
            wall(inner, dx - hw, z1 + in, dx + hw, z1 + in, 3.0, h, 3.6, 3.2, false);
            box(maroon, dx - hw - 0.12, z1 - 0.12, dx - hw + 0.05, z1 + 0.12, 0, 3.0, false);
            box(maroon, dx + hw - 0.05, z1 - 0.12, dx + hw + 0.12, z1 + 0.12, 0, 3.0, false);
            box(maroon, dx - hw - 0.12, z1 - 0.12, dx + hw + 0.12, z1 + 0.12, 3.0, 3.12, false);

            // porch, steps and name board over the entrance
            double porch = z1 - 2.6, pw = 3.6;
            box(stone, dx - pw, z1 - 3.0, dx + pw, z1, 3.7, 4.15, false);
            for (double px : new double[]{-3.2, 3.2}) {
                box(stone, dx + px - 0.22, porch - 0.22, dx + px + 0.22, porch + 0.22, 0, 3.7, false);
                obstacles.add(new double[]{dx + px, porch, 0.55});
            }
            for (int i = 0; i < 2; i++) box(concrete, dx - pw, z1 - (3.4 - i * 0.8), dx + pw, z1, i * 0.15, (i + 1) * 0.15, false);
            signFacing(b.name, dx, 4.15, porch - 0.46, 0, -1, 3.6);

            // roof, parapet and solar panels
            flat(concrete, x1, z1, x2, z2, h);
            box(maroon, x1 - 0.3, z1 - 0.3, x2 + 0.3, z1 + 0.1, h - 0.1, h + 0.8, false);
            box(maroon, x1 - 0.3, z2 - 0.1, x2 + 0.3, z2 + 0.3, h - 0.1, h + 0.8, false);
            box(maroon, x1 - 0.3, z1 + 0.1, x1 + 0.1, z2 - 0.1, h - 0.1, h + 0.8, false);
            box(maroon, x2 - 0.1, z1 + 0.1, x2 + 0.3, z2 - 0.1, h - 0.1, h + 0.8, false);
            for (double sx = x1 + 2.5; sx <= x2 - 4.5; sx += 4.2)
                faces.add(new Face(solar, 16, false, new double[]{sx, h + 0.2, b.z + 1.2, 0, 0.999}, new double[]{sx + 3.0, h + 0.2, b.z + 1.2, 0.999, 0.999},
                        new double[]{sx + 3.0, h + 1.0, b.z + 3.4, 0.999, 0}, new double[]{sx, h + 1.0, b.z + 3.4, 0, 0}));

            // floors, ceilings and slabs
            double ix1 = x1 + in, ix2 = x2 - in, iz1 = z1 + in, iz2 = z2 - in;
            horizontal(floorTex[0], 0.05, new double[]{ix1, iz1}, new double[]{ix2, iz1}, new double[]{ix2, iz2}, new double[]{ix1, iz2});
            for (int L = 1; L <= 4; L++) {
                double y = gbFloorY(L);
                double[][][] rects = L == 4 ? new double[][][]{{{ix1, iz1}, {ix2, iz2}}}
                        : new double[][][]{{{ix1, iz1}, {ix2, GB_HOLE_Z1}}, {{ix1, GB_HOLE_Z1}, {GB_HOLE_X1, iz2}}};
                for (double[][] r : rects) {
                    double[][] pts = {{r[0][0], r[0][1]}, {r[1][0], r[0][1]}, {r[1][0], r[1][1]}, {r[0][0], r[1][1]}};
                    if (L < 4) horizontal(floorTex[L], y, pts);
                    horizontal(ceil, L == 4 ? h - 0.2 : y - 0.25, pts);
                }
                if (L < 4) {
                    wall(concrete, GB_HOLE_X1, GB_HOLE_Z1, GB_HOLE_X2, GB_HOLE_Z1, y - 0.25, y, 2, 0.25, false);
                    wall(concrete, GB_HOLE_X1, GB_HOLE_Z1, GB_HOLE_X1, GB_HOLE_Z2, y - 0.25, y, 2, 0.25, false);
                }
            }

            // stairs: two flights per storey with a landing, floating concrete treads and handrails
            double run = (GB_STAIR_Z1 - GB_STAIR_Z0) / 9, mid = (GB_XA2 + GB_XB1) / 2;
            for (int L = 0; L <= 2; L++) {
                double y0 = gbFloorY(L);
                for (int i = 0; i < 9; i++) {
                    double za = GB_STAIR_Z0 + i * run, zb = za + run;
                    double topA = y0 + 1.6 * (i + 1) / 9, topB = y0 + 1.6 + 1.6 * (9 - i) / 9;
                    box(concrete, GB_XA1, za, GB_XA2, zb, L == 0 ? 0.05 : topA - 0.18, topA, false);
                    box(concrete, GB_XB1, za, GB_XB2, zb, L == 0 ? 0.05 : topB - 0.18, topB, false);
                }
                box(concrete, GB_XA1, GB_STAIR_Z1, GB_XB2, GB_HOLE_Z2, y0 + 1.4, y0 + 1.6, false);
                rod(metal, GB_XA1 + 0.03, y0 + 0.95, GB_STAIR_Z0, GB_XA1 + 0.03, y0 + 2.55, GB_STAIR_Z1, 0.03);
                rod(metal, GB_XB2 - 0.03, y0 + 4.15, GB_STAIR_Z0, GB_XB2 - 0.03, y0 + 2.55, GB_STAIR_Z1, 0.03);
                rod(metal, mid, y0 + 0.95, GB_STAIR_Z0, mid, y0 + 2.55, GB_STAIR_Z1, 0.03);
                rod(metal, mid, y0 + 4.15, GB_STAIR_Z0, mid, y0 + 2.55, GB_STAIR_Z1, 0.03);
            }
            double yt = gbFloorY(3);
            box(metal, GB_HOLE_X1, GB_HOLE_Z1 - 0.04, GB_XB1 - 0.03, GB_HOLE_Z1 + 0.04, yt, yt + 1.0, false);   // fence round the stair void on the top floor
            box(metal, GB_XB1 - 0.04, GB_HOLE_Z1, GB_XB1 + 0.0, GB_HOLE_Z2, yt, yt + 1.0, false);

            // partitions, door trims and signs on every floor
            String[][] roomNames = {{"ADMIN OFFICE", "SEMINAR ROOM"}, {"ROOM 101", "ROOM 102"}, {"COMPUTER LAB 1", "COMPUTER LAB 2"}, {"LIBRARY", "STAFF ROOM"}};
            String[] floorSign = {"GROUND FLOOR", "FIRST FLOOR", "SECOND FLOOR", "THIRD FLOOR"};
            for (int L = 0; L <= 3; L++) {
                double y = gbFloorY(L);
                for (double[] w : GB_WALLS) wall(paint, w[0], w[1], w[2], w[3], y, y + 2.95, 2, 2, false);
                wall(paint, -45.4, 18, -43.8, 18, y + 2.1, y + 2.95, 2, 2, false);
                wall(paint, -39.8, 18, -38.2, 18, y + 2.1, y + 2.95, 2, 2, false);
                for (double tx : new double[]{-45.4, -43.8, -39.8, -38.2}) box(wood, tx - 0.04, 17.95, tx + 0.04, 18.05, y, y + 2.1, false);
                signFacing(roomNames[L][0], -44.6, y + 2.3, 17.94, 0, -1, 1.5);
                signFacing(roomNames[L][1], -39.0, y + 2.3, 17.94, 0, -1, 1.5);
                for (double[] bd : new double[][]{{-47.3, -46.1}, {-42.8, -41.0}, {-37.6, -36.4}})
                    panel(boardTex, bd[0], 17.93, bd[1], 17.93, y + 0.95, y + 1.95);
                signFacing(floorSign[L], -35.95, y + 1.95, 20.4, 1, 0, 2.6);
                for (double lx : new double[]{-45, -40, -35}) box(lampGlass, lx - 0.7, 15.3, lx + 0.7, 15.5, y + 2.87, y + 2.95, true);
                box(lampGlass, -34.2, 20.4, -33.0, 20.6, y + 2.87, y + 2.95, true);
                gbRoom(L, -48, L == 0 ? 0 : L);
                gbRoom(L, -42, L == 0 ? 2 + 0 : L);
                // wooden bench in the hall
                box(wood, -47.4, 15.4, -45.0, 15.9, y + 0.43, y + 0.5, false);
                box(wood, -47.4, 15.9, -45.0, 15.97, y + 0.5, y + 0.95, false);
                obs(-46.2, 15.65, 0.9, L);
            }

            // ground-floor lobby: reception counter, sofas, notice board
            double y = gbFloorY(0);
            box(orange, -38.2, 15.2, -35.2, 15.8, y, y + 1.1, false);
            box(wood, -38.3, 15.1, -35.1, 15.9, y + 1.1, y + 1.18, false);
            signFacing("RECEPTION", -36.7, y + 0.35, 15.18, 0, -1, 2.0);
            for (double ox = -37.9; ox <= -35.4; ox += 0.9) obs(ox, 15.5, 0.8, 0);
            box(canopyBlue, -47.5, 16.9, -45.1, 17.7, y, y + 0.45, false);
            box(canopyBlue, -47.5, 17.7, -45.1, 17.9, y + 0.45, y + 0.95, false);
            obs(-46.3, 17.3, 1.1, 0);
            panel(boardTex, -47.9, 14.0, -47.9, 16.0, y + 1.0, y + 2.0);
            for (double[] pot : new double[][]{{-47.4, 13.7}, {-32.6, 13.7}, {-32.7, 21.6}}) {
                box(maroon, pot[0] - 0.22, pot[1] - 0.22, pot[0] + 0.22, pot[1] + 0.22, y, y + 0.4, false);
                box(grass, pot[0] - 0.3, pot[1] - 0.3, pot[0] + 0.3, pot[1] + 0.3, y + 0.4, y + 1.2, false);
                obs(pot[0], pot[1], 0.4, 0);
            }

            // people inside
            Walker[] people = {
                new Walker(-36.8, 16.5, -34.9, 16.5, 0.0, new Color(0x8E3F6F), "Meena",
                        "Welcome to the Green Building! I am at the reception on the ground floor.",
                        "The stairs are at the east end of the hall. Classrooms are on the first floor, computer labs on the second and the library on the third."),
                new Walker(-46.5, 25.2, -44.3, 25.2, 1.0, new Color(0x2F6F8F), "Prof. Suresh",
                        "Welcome to Room 101! Please take a seat.",
                        "The first floor has all our regular classrooms."),
                new Walker(-46.0, 15.9, -37.5, 15.9, 2.0, new Color(0xC8463C), "Divya",
                        "Hi! I am heading to class on this floor.",
                        "The library on the third floor is the quietest place on campus."),
                new Walker(-40.8, 25.4, -38.5, 25.4, 0.5, new Color(0x3E8E5A), "Arun",
                        "Hello! I look after the computer labs.",
                        "Every system here has the latest software installed."),
                new Walker(-46.4, 19.4, -43.4, 19.4, 0.7, new Color(0x7B52A8), "Kavitha",
                        "Shh... welcome to the library. Take any book you like.",
                        "Please keep your voice down!")};
            double[] floors = {0, 1, 1, 2, 3};
            for (int i = 0; i < people.length; i++) { people[i].floorY = gbFloorY((int) floors[i]); walkers.add(people[i]); }
        }

        /** Slim square rod between two points (used for the statue arms). */
        private void rod(Texture t, double ax, double ay, double az, double bx, double by, double bz, double r) {
            double dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.sqrt(dx * dx + dy * dy + dz * dz);
            dx /= len; dy /= len; dz /= len;
            double hx = 0, hy = 0, hz = 1;
            if (Math.abs(dz) > 0.9) { hx = 1; hz = 0; }
            double ux = dy * hz - dz * hy, uy = dz * hx - dx * hz, uz = dx * hy - dy * hx;
            double ul = Math.sqrt(ux * ux + uy * uy + uz * uz);
            ux /= ul; uy /= ul; uz /= ul;
            double vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
            int[][] sg = {{-1, -1}, {1, -1}, {1, 1}, {-1, 1}};
            double[][] c0 = new double[4][], c1 = new double[4][];
            for (int k = 0; k < 4; k++) {
                double su = sg[k][0] * r, sv = sg[k][1] * r;
                c0[k] = new double[]{ax + ux * su + vx * sv, ay + uy * su + vy * sv, az + uz * su + vz * sv};
                c1[k] = new double[]{bx + ux * su + vx * sv, by + uy * su + vy * sv, bz + uz * su + vz * sv};
            }
            for (int k = 0; k < 4; k++) {
                int n = (k + 1) % 4;
                faces.add(new Face(t, 16, false,
                        new double[]{c0[k][0], c0[k][1], c0[k][2], 0, 0}, new double[]{c0[n][0], c0[n][1], c0[n][2], 1, 0},
                        new double[]{c1[n][0], c1[n][1], c1[n][2], 1, 1}, new double[]{c1[k][0], c1[k][1], c1[k][2], 0, 1}));
            }
            faces.add(new Face(t, 16, false,
                    new double[]{c1[0][0], c1[0][1], c1[0][2], 0, 0}, new double[]{c1[1][0], c1[1][1], c1[1][2], 1, 0},
                    new double[]{c1[2][0], c1[2][1], c1[2][2], 1, 1}, new double[]{c1[3][0], c1[3][1], c1[3][2], 0, 1}));
        }

        /** Steel asterisk sculpture on a stone plinth, arms in the plane you face when walking in from the gate. */
        private void addAsteriskStatue(double cx, double cz) {
            box(stone, cx - 2.2, cz - 2.2, cx + 2.2, cz + 2.2, 0, 0.35, false);
            box(stone, cx - 1.5, cz - 1.5, cx + 1.5, cz + 1.5, 0.35, 0.8, false);
            box(maroon, cx - 0.7, cz - 0.7, cx + 0.7, cz + 0.7, 0.8, 1.3, false);
            double cy = 4.9;
            rod(steel, cx, 1.3, cz, cx, cy, cz, 0.2);
            for (int deg : new int[]{90, 30, 150, -30, 210})
                rod(steel, cx, cy, cz, cx, cy + 2.6 * Math.sin(Math.toRadians(deg)), cz + 2.6 * Math.cos(Math.toRadians(deg)), 0.17);
            obstacles.add(new double[]{cx, cz, 2.0});
        }

        /** A bench in resting-bench orange, facing west towards the statue. */
        private void addOrangeBench(double x, double z) {
            box(orange, x - 0.38, z - 1.2, x + 0.38, z + 1.2, 0.45, 0.58, false);
            box(orange, x + 0.28, z - 1.2, x + 0.38, z + 1.2, 0.58, 1.15, false);
            for (double s : new double[]{-1.05, 1.05}) box(metal, x - 0.3, z + s - 0.06, x + 0.3, z + s + 0.06, 0, 0.45, false);
            seats.add(new Seat("Orange Bench", x, 0.58, z - 0.6, -Math.PI / 2));
            seats.add(new Seat("Orange Bench", x, 0.58, z + 0.6, -Math.PI / 2));
        }

        /** Paved round pad with a table and four benches; optionally shaded by an umbrella. */
        /** Big, spread-out resting area in front of the A-Block and C-Block: paved plaza, round hut, seats and many trees. */
        private void addRestingArea(double cx, double cz) {
            discAt(paving, cx, cz, 12, 0.03);
            addGazebo(cx, cz);                                  // the round hut
            addMeetUp(cx - 9.5, cz + 9.5, false);
            addMeetUp(cx + 9.5, cz - 9.5, true);
            addMeetUp(cx - 9.5, cz - 9.5, false);
            addMeetUp(cx + 9.5, cz + 9.5, false);
            addBench(cx - 8, cz + 18);
            addBench(cx + 8, cz + 18);
            addBench(cx, cz - 17);
            for (int k = 0; k < 18; k++) {                       // wide, loose ring of trees round the plaza
                double a = k * 2 * Math.PI / 18 + 0.2;
                double r = 1 + 0.12 * Math.sin(k * 2.3);          // uneven spacing so it looks natural
                addTree(cx + Math.cos(a) * 23 * r, cz + Math.sin(a) * 20 * r);
            }
            for (double z = cz - 16; z <= cz + 17; z += 11) {    // tree rows along the sides, well apart
                addTree(cx - 31, z);
                addTree(cx + 30, z + 4);
            }
            for (double x = cx - 18; x <= cx + 18; x += 12) addTree(x, cz - 25);
            for (double[] t : new double[][]{{-15, -4}, {16, 3}, {-13, 13}, {14, -12}, {0, 16}, {-3, -16}})
                addTree(cx + t[0], cz + t[1]);
        }

        /** Sign board facing +z (towards the entrance road). */
        private void signBoard(String text, double cx, double y, double z, double width) {
            Texture sg = Textures.sign(text);
            double hw = width / 2;
            faces.add(new Face(sg, 512 / width, false,
                    new double[]{cx + hw, y, z, 0, 0.999}, new double[]{cx - hw, y, z, 0.999, 0.999},
                    new double[]{cx - hw, y + width / 8, z, 0.999, 0}, new double[]{cx + hw, y + width / 8, z, 0, 0}));
        }

        /** A roof plane, drawn from both sides. */
        private void roofPlane(Texture top, Texture under, double x1, double x2,
                               double za, double ya, double zb, double yb) {
            double[] a = {x1, ya, za, 0, 0}, b = {x2, ya, za, 4, 0}, c = {x2, yb, zb, 4, 2}, d = {x1, yb, zb, 0, 2};
            faces.add(new Face(top, 10, false, a, b, c, d));
            faces.add(new Face(under, 10, false, d, c, b, a));
        }

        /** Safety-glass pane between two points, in about 1.4 m wide framed sections, visible from both sides. */
        private void glassScreen(double xa, double za, double xb, double zb, double y1, double y2) {
            int n = Math.max(1, (int) Math.round(Math.hypot(xb - xa, zb - za) / 1.4));
            for (int i = 0; i < n; i++) {
                double ax = xa + (xb - xa) * i / n, az = za + (zb - za) * i / n;
                double bx = xa + (xb - xa) * (i + 1) / n, bz = za + (zb - za) * (i + 1) / n;
                double[] p0 = {ax, y1, az, 0, 1}, p1 = {bx, y1, bz, 1, 1}, p2 = {bx, y2, bz, 1, 0}, p3 = {ax, y2, az, 0, 0};
                faces.add(new Face(glassPane, 16, false, p0, p1, p2, p3));
                faces.add(new Face(glassPane, 16, false, p3, p2, p1, p0));
            }
        }

        /** Shelf unit full of notebooks: along z at fixed x (alongZ) or along x at fixed z. 'side' is +1/-1: the way the shelf faces. */
        private void shelfUnit(boolean alongZ, double fixed, double from, double to, double side, int seed) {
            Texture[] cols = {canopyRed, canopyBlue, canopyGold, orange, white, canopyBlue};
            double lo = fixed - (side > 0 ? 0 : 0.55), hi = fixed + (side > 0 ? 0.55 : 0);    // unit depth 0.55 behind 'fixed' wall line
            for (int lvl = 0; lvl < 4; lvl++) {
                double y = 0.35 + lvl * 0.5;
                if (alongZ) box(wood, lo, from, hi, to, y, y + 0.04, false); else box(wood, from, lo, to, hi, y, y + 0.04, false);
                int n = 0;
                for (double t = from + 0.1; t < to - 0.2; t += 0.21, n++) {
                    double hh = 0.2 + 0.1 * ((n + lvl) % 3);
                    Texture c = cols[(n + lvl * 2 + seed) % cols.length];
                    double d0 = side > 0 ? lo + 0.08 : hi - 0.42, d1 = d0 + 0.34;
                    if (alongZ) box(c, d0, t, d1, t + 0.15, y + 0.04, y + 0.04 + hh, false);
                    else box(c, t, d0, t + 0.15, d1, y + 0.04, y + 0.04 + hh, false);
                }
            }
            if (alongZ) { box(metal, lo, from, hi, from + 0.06, 0, 2.3, false); box(metal, lo, to - 0.06, hi, to, 0, 2.3, false); }
            else { box(metal, from, lo, from + 0.06, hi, 0, 2.3, false); box(metal, to - 0.06, lo, to, hi, 0, 2.3, false); }
            for (double t = from + 0.3; t <= to; t += 1.2)
                obstacles.add(alongZ ? new double[]{(lo + hi) / 2, t, 0.65} : new double[]{t, (lo + hi) / 2, 0.65});
        }

        /** Walk-in, L-shaped College Shop: Print Shop at the end of the back arm, Stationery Shop at the east end of the front arm,
         *  each with a counter and a safety-glass screen for the shopkeeper. */
        private void addCollegeShop(Building b) {
            final double X1 = SHOP_X1, X2 = SHOP_X2, XV = SHOP_XV, Z1 = SHOP_Z1, ZM = SHOP_ZM, Z2 = SHOP_Z2, h = b.h, dw = 1.5, dx = SHOP_DOOR_X;
            Texture facade = Textures.facade(b.wall, b.brick, false), paint = Textures.plain(0xF4EBD2, 4),
                    tile = Textures.plain(0xD9D2C0, 6);
            // walls, counter-clockwise: outside in the facade, inside in plain paint
            double[][] solid = {{X1, Z1, dx - dw, Z1}, {dx + dw, Z1, X2, Z1}, {X2, Z1, X2, ZM}, {X2, ZM, XV, ZM},
                    {XV, ZM, XV, Z2}, {XV, Z2, X1, Z2}, {X1, Z2, X1, Z1}};
            for (double[] sd : solid) {
                double len = Math.hypot(sd[2] - sd[0], sd[3] - sd[1]);
                wall(facade, sd[0], sd[1], sd[2], sd[3], 0, h, len / Math.max(1, Math.round(len / 3.2)), 3.2, false);
                wall(paint, sd[2], sd[3], sd[0], sd[1], 0, h, 2, 2, false);
            }
            wall(facade, dx - dw, Z1, dx + dw, Z1, 3.0, h, 3, 1.2, false);              // lintel above the doorway
            wall(paint, dx + dw, Z1, dx - dw, Z1, 3.0, h, 2, 2, false);
            box(maroon, dx - dw - 0.12, Z1 - 0.12, dx - dw + 0.05, Z1 + 0.12, 0, 3.0, false);
            box(maroon, dx + dw - 0.05, Z1 - 0.12, dx + dw + 0.12, Z1 + 0.12, 0, 3.0, false);
            signFacing(b.name, dx, 3.3, Z1 - 0.08, 0, -1, 4.2);
            box(maroon, dx - 3.6, Z1 - 1.5, dx + 3.6, Z1, 3.55, 3.7, false);             // entrance canopy on two posts
            for (double sx : new double[]{-3.3, 3.3}) {
                box(stone, dx + sx - 0.14, Z1 - 1.4, dx + sx + 0.14, Z1 - 1.12, 0, 3.55, false);
                obstacles.add(new double[]{dx + sx, Z1 - 1.26, 0.35});
            }
            // floors, ceilings, tube lights, roofs and parapets for the two arms
            double[][] arms = {{X1, Z1, X2, ZM}, {X1, ZM, XV, Z2}};
            for (double[] r : arms) {
                horizontal(tile, 0.05, new double[]{r[0], r[1]}, new double[]{r[2], r[1]}, new double[]{r[2], r[3]}, new double[]{r[0], r[3]});
                horizontal(paint, h - 0.2, new double[]{r[0], r[1]}, new double[]{r[2], r[1]}, new double[]{r[2], r[3]}, new double[]{r[0], r[3]});
                flat(concrete, r[0], r[1], r[2], r[3], h);
            }
            for (double lx = X1 + 2.0; lx < X2 - 0.5; lx += 3.6) box(lampGlass, lx - 0.7, ZM - 3.0, lx + 0.7, ZM - 2.8, h - 0.27, h - 0.2, true);
            for (double lz = ZM + 1.4; lz < Z2 - 0.5; lz += 2.6) box(lampGlass, X1 + 2.6, lz - 0.7, X1 + 2.8, lz + 0.7, h - 0.27, h - 0.2, true);
            double[][] cap = {{X1 - 0.3, Z1 - 0.3, X2 + 0.3, Z1 + 0.1}, {X2 - 0.1, Z1 + 0.1, X2 + 0.3, ZM + 0.3},
                    {XV - 0.1, ZM - 0.1, X2 + 0.3, ZM + 0.3}, {XV - 0.1, ZM + 0.3, XV + 0.3, Z2 + 0.3},
                    {X1 - 0.3, Z2 - 0.1, XV + 0.3, Z2 + 0.3}, {X1 - 0.3, Z1 + 0.1, X1 + 0.1, Z2 - 0.1}};
            for (double[] c : cap) box(maroon, c[0], c[1], c[2], c[3], h - 0.1, h + 0.7, false);

            // ---------- Print Shop: end of the back arm ----------
            double pz = 38.0;                                                              // counter line
            box(orange, X1, pz - 0.3, XV, pz + 0.3, 0, 1.1, false);
            box(wood, X1, pz - 0.4, XV, pz + 0.4, 1.1, 1.18, false);
            glassScreen(X1 + 0.05, pz, XV - 0.05, pz, 1.5, 2.6);                         // safety glass, with a gap above the counter
            box(metal, X1, pz - 0.05, XV, pz + 0.05, 2.6, 2.7, false);
            box(metal, X1, pz - 0.05, X1 + 0.06, pz + 0.05, 1.18, 2.6, false);
            box(metal, XV - 0.06, pz - 0.05, XV, pz + 0.05, 1.18, 2.6, false);
            box(metal, X1, pz - 0.2, XV, pz - 0.1, 2.7, 3.3, false);                      // header carrying the sign
            signFacing("PRINT SHOP", (X1 + XV) / 2, 2.75, pz - 0.22, 0, -1, 4.2);
            signFacing("B/W Rs 2   COLOUR Rs 10   SCAN Rs 5", X1 + 0.06, 1.7, 36.2, 1, 0, 3.0);
            for (double zc : new double[]{39.0, 40.15}) {                                  // photocopiers behind the counter
                box(white, X1 + 0.2, zc - 0.5, X1 + 1.2, zc + 0.5, 0, 1.0, false);
                box(metal, X1 + 0.2, zc - 0.5, X1 + 1.2, zc + 0.5, 1.0, 1.1, false);
                box(lampGlass, X1 + 1.2, zc - 0.3, X1 + 1.26, zc + 0.3, 0.78, 0.98, true);
                box(canopyBlue, X1 + 1.2, zc - 0.4, X1 + 1.5, zc + 0.4, 0.45, 0.52, false);
            }
            box(metal, XV - 2.6, Z2 - 1.0, XV - 0.4, Z2 - 0.2, 0, 1.1, false);              // large-format plotter on the back wall
            box(white, XV - 2.5, Z2 - 0.9, XV - 0.5, Z2 - 0.3, 1.1, 1.4, false);
            box(lampGlass, XV - 2.6, Z2 - 0.7, XV - 2.54, Z2 - 0.45, 0.9, 1.05, true);
            box(wood, XV - 3.0, pz + 0.5, XV - 1.2, pz + 1.3, 0.75, 0.82, false);            // paper and computer on a desk behind the counter
            box(metal, XV - 2.5, pz + 0.7, XV - 2.0, pz + 1.1, 0.82, 1.05, false);
            for (double ox = X1 + 0.5; ox <= XV - 0.4; ox += 1.1) obstacles.add(new double[]{ox, pz, 0.8});
            // a few paper reams on the counter
            for (int k = 0; k < 3; k++) box(white, XV - 1.6 + k * 0.4, pz + 0.05, XV - 1.25 + k * 0.4, pz + 0.35, 1.18, 1.3 + 0.06 * k, false);

            // ---------- Stationery Shop: east end of the front arm ----------
            double sx = -21.0;                                                              // counter line
            box(canopyBlue, sx - 0.3, Z1, sx + 0.3, ZM, 0, 1.1, false);
            box(wood, sx - 0.4, Z1, sx + 0.4, ZM, 1.1, 1.18, false);
            glassScreen(sx, Z1 + 0.05, sx, ZM - 0.05, 1.5, 2.6);
            box(metal, sx - 0.05, Z1, sx + 0.05, ZM, 2.6, 2.7, false);
            box(metal, sx - 0.05, Z1, sx + 0.05, Z1 + 0.06, 1.18, 2.6, false);
            box(metal, sx - 0.05, ZM - 0.06, sx + 0.05, ZM, 1.18, 2.6, false);
            box(metal, sx - 0.2, Z1, sx - 0.1, ZM, 2.7, 3.3, false);
            signFacing("STATIONERY SHOP", sx - 0.22, 2.75, (Z1 + ZM) / 2, -1, 0, 4.6);
            box(metal, sx + 0.05, Z1 + 1.3, sx + 0.55, Z1 + 1.9, 1.18, 1.4, false);          // cash register on the counter
            box(lampGlass, sx + 0.55, Z1 + 1.35, sx + 0.59, Z1 + 1.85, 1.25, 1.38, true);
            box(canopyRed, sx - 0.1, Z1 + 3.2, sx + 0.2, Z1 + 3.5, 1.18, 1.35, false);       // pen stand
            shelfUnit(true, X2 - 0.55, Z1 + 0.3, ZM - 0.3, 1, 1);                              // shelves on the east wall, behind the shopkeeper (facing west)
            for (double oz = Z1 + 0.6; oz <= ZM - 0.4; oz += 1.1) obstacles.add(new double[]{sx, oz, 0.8});
            // customer side: notebooks and pens along the back wall of the arm, and a display table
            shelfUnit(false, ZM - 0.55, XV + 0.35, sx - 1.0, 1, 2);
            double tx = -23.4, tz = Z1 + 2.3;
            box(wood, tx - 0.5, tz - 0.8, tx + 0.5, tz + 0.8, 0.75, 0.82, false);
            box(metal, tx - 0.4, tz - 0.7, tx - 0.34, tz - 0.64, 0, 0.75, false);
            box(metal, tx + 0.34, tz + 0.64, tx + 0.4, tz + 0.7, 0, 0.75, false);
            Texture[] cols = {canopyRed, canopyBlue, canopyGold, orange, white};
            for (int k = 0; k < 5; k++) box(cols[k], tx - 0.4, tz - 0.7 + k * 0.3, tx + 0.1, tz - 0.45 + k * 0.3, 0.82, 0.9, false);
            obstacles.add(new double[]{tx, tz, 0.8});

            // the two shopkeepers, safe behind their glass
            walkers.add(new Walker(-30.2, 39.3, -29.0, 39.3, 0.5, new Color(0x2F6F8F), "Ravi",
                    "Welcome to the Print Shop! Black and white prints are Rs 2 a page.",
                    "Need a scan or a colour print? Just tell me through the glass."));
            walkers.add(new Walker(-19.5, Z1 + 1.2, -19.5, ZM - 1.2, 2.0, new Color(0x8F3F6F), "Lakshmi",
                    "Welcome to the Stationery Shop! Notebooks, pens and files are on the shelves.",
                    "Pay at the counter here, behind the glass."));
        }

        /** Paved walkway with two lamps between the EPL LAB and the MEC LAB. */
        private void addLabsWalkway() {
            horizontal(paving, 0.05, new double[]{-6, 71}, new double[]{0, 71}, new double[]{0, 85}, new double[]{-6, 85});
            addLamp(-4.2, 72); addLamp(-1.8, 84);
        }

        /** An orange bench 2.2 m long. alongZ: runs north-south; backSide: which side (+1/-1) the backrest is on. */
        private void orangeBench(double x, double z, boolean alongZ, int backSide) {
            double a = 1.1, t = 0.35;
            if (alongZ) {
                box(orange, x - t, z - a, x + t, z + a, 0.45, 0.58, false);
                box(orange, backSide > 0 ? x + t : x - t - 0.07, z - a, backSide > 0 ? x + t + 0.07 : x - t, z + a, 0.58, 1.15, false);
                for (double sz : new double[]{-0.9, 0.9}) box(metal, x - 0.3, z + sz - 0.05, x + 0.3, z + sz + 0.05, 0, 0.45, false);
                double yaw = backSide > 0 ? -Math.PI / 2 : Math.PI / 2;
                seats.add(new Seat("Orange Bench", x, 0.58, z - 0.45, yaw));
                seats.add(new Seat("Orange Bench", x, 0.58, z + 0.45, yaw));
                obstacles.add(new double[]{x, z - 0.55, 0.7});
                obstacles.add(new double[]{x, z + 0.55, 0.7});
            } else {
                box(orange, x - a, z - t, x + a, z + t, 0.45, 0.58, false);
                box(orange, x - a, backSide > 0 ? z + t : z - t - 0.07, x + a, backSide > 0 ? z + t + 0.07 : z - t, 0.58, 1.15, false);
                for (double sx : new double[]{-0.9, 0.9}) box(metal, x + sx - 0.05, z - 0.3, x + sx + 0.05, z + 0.3, 0, 0.45, false);
                double yaw = backSide > 0 ? Math.PI : 0;
                seats.add(new Seat("Orange Bench", x - 0.45, 0.58, z, yaw));
                seats.add(new Seat("Orange Bench", x + 0.45, 0.58, z, yaw));
                obstacles.add(new double[]{x - 0.55, z, 0.7});
                obstacles.add(new double[]{x + 0.55, z, 0.7});
            }
        }

        /** Astronaut sculpture made of stacked steel slats, on a white platform with a bright orange frame, as on the RIT campus. */
        private void addSculpture(double cx, double cz) {
            discAt(paving, cx, cz, 6.5, 0.035);
            box(white, cx - 2.6, cz - 2.2, cx + 2.6, cz + 2.2, 0, 0.06, false);        // low platform, one inch above the plaza
            signFacing("STEEL ASTRONAUT", cx - 2.62, 0.02, cz, -1, 0, 2.4);
            // The figure is a stack of thin steel plates standing edge-on to the road: from the front (looking
            // along the road) you look between the plates and the figure all but disappears; from the side the
            // plates overlap and it looks solid; from the back only the plate edges show a little.
            double y0 = 0.06;
            double[][] parts = {                    // x1, x2, z1, z2, y1, y2 (relative to the sculpture)
                {-0.35, 0.20, 0.08, 0.42, 0.00, 0.20}, {-0.35, 0.20, -0.42, -0.08, 0.00, 0.20},   // boots
                {-0.20, 0.20, 0.09, 0.41, 0.20, 1.15}, {-0.20, 0.20, -0.41, -0.09, 0.20, 1.15},   // legs
                {-0.22, 0.22, -0.52, 0.52, 1.10, 1.45},                                            // hips
                {-0.30, 0.30, -0.60, 0.60, 1.45, 2.20},                                            // torso
                {0.30, 0.75, -0.42, 0.42, 1.50, 2.15},                                             // life-support backpack
                {-0.17, 0.17, 0.61, 0.95, 0.95, 2.10}, {-0.17, 0.17, -0.95, -0.61, 0.95, 2.10},   // arms and gloves
                {-0.30, 0.30, -0.34, 0.34, 2.20, 2.70}};                                           // helmet
            for (double z = -0.95; z <= 0.951; z += 0.1) {
                for (double[] q : parts)
                    if (z >= q[2] && z <= q[3])
                        box(slats, cx + q[0], cz + z, cx + q[1], cz + z + 0.025, y0 + q[4], y0 + q[5], false);
            }
            obstacles.add(new double[]{cx, cz, 1.6});
            // straight upright at the front right corner (as seen from the road), arm over the figure, tilted leg at the back left corner
            rod(orange, cx - 2.1, 0.06, cz - 1.75, cx - 2.1, 4.9, cz - 1.75, 0.12);
            rod(orange, cx - 2.1, 4.9, cz - 1.75, cx + 0.6, 4.9, cz + 1.2, 0.12);
            rod(orange, cx + 0.6, 4.9, cz + 1.2, cx + 1.6, 0.05, cz + 3.6, 0.12);
            obstacles.add(new double[]{cx - 2.1, cz - 1.75, 0.3});
            obstacles.add(new double[]{cx + 1.6, cz + 3.6, 0.3});
            // orange benches behind the astronaut, facing it, with gaps between them to walk through
            for (double bz : new double[]{-5.5, 0, 5.5}) {
                double bx = cx + 3.8;
                box(orange, bx - 0.35, cz + bz - 1.1, bx + 0.35, cz + bz + 1.1, 0.45, 0.58, false);
                box(orange, bx + 0.35, cz + bz - 1.1, bx + 0.42, cz + bz + 1.1, 0.58, 1.15, false);
                for (double sz : new double[]{-0.9, 0.9}) box(metal, bx - 0.3, cz + bz + sz - 0.05, bx + 0.3, cz + bz + sz + 0.05, 0, 0.45, false);
                seats.add(new Seat("Orange Bench", bx, 0.58, cz + bz - 0.45, -Math.PI / 2));
                seats.add(new Seat("Orange Bench", bx, 0.58, cz + bz + 0.45, -Math.PI / 2));
                obstacles.add(new double[]{bx, cz + bz - 0.55, 0.75});
                obstacles.add(new double[]{bx, cz + bz + 0.55, 0.75});
            }
            // ten more orange benches in the shape of a cross behind the zig-zag of trees
            double ccx = cx + 24, ccz = cz;
            for (double d : new double[]{-11.4, -7.6, -3.8, 3.8, 7.6, 11.4}) {
                if (Math.abs(d) <= 7.6) orangeBench(ccx, ccz + d, true, 1);              // upright of the cross, facing east
                orangeBench(ccx + d, ccz, false, -1);                                       // crossbar, facing north
            }
            // shade trees in a zig-zag line behind the benches; the trunks block, but the gaps between them are wide enough to walk through
            for (int k = 0; k < 11; k++) {
                double tx = cx + (k % 2 == 0 ? 6.4 : 10.2), tz = cz - 33 + k * 6.6;      // 6.6 m apart along the line, zig-zag in and out
                double treeHeight = 5.2 + Math.abs(Math.sin(tx * 3.1 + tz)) * 2;
                keepTrees.add(new double[]{tx, tz, treeHeight});                         // kept even though it is inside the sculpture's area
                obstacles.add(new double[]{tx, tz, 0.7});
            }
            seats.add(new Seat("platform edge", cx - 2.8, 0.06, cz + 1.2, -Math.PI / 2));
        }

        /** One straight wing of the V-shaped canteen: u runs along the wing, t across it (towards the inside of the V). */
        private final class Wing {
            final double px, pz, dx, dz, nx, nz;
            final boolean flip;
            Wing(double px, double pz, double dx, double dz, double nx, double nz, boolean flip) {
                this.px = px; this.pz = pz; this.dx = dx; this.dz = dz; this.nx = nx; this.nz = nz; this.flip = flip;
            }
            double x(double u, double t) { return px + dx * u + nx * t; }
            double z(double u, double t) { return pz + dz * u + nz * t; }
        }

        /** A flat polygon facing up, drawn from both sides. pts are {x, z}. */
        private void horizontal(Texture t, double y, double[]... pts) {
            double[][] f = new double[pts.length][], r = new double[pts.length][];
            for (int i = 0; i < pts.length; i++) {
                f[i] = new double[]{pts[i][0], y, pts[i][1], pts[i][0] / 4, pts[i][1] / 4};
                r[pts.length - 1 - i] = f[i];
            }
            faces.add(new Face(t, 16, false, f));
            faces.add(new Face(t, 16, false, r));
        }

        /** A box lined up with a wing (u1 < u2 along the wing, t1 < t2 across it). */
        private void wingBox(Wing w, Texture tex, double u1, double t1, double u2, double t2, double y1, double y2) {
            double[][] p = {{w.x(u1, t1), w.z(u1, t1)}, {w.x(u2, t1), w.z(u2, t1)},
                    {w.x(u2, t2), w.z(u2, t2)}, {w.x(u1, t2), w.z(u1, t2)}};
            if (w.flip) p = new double[][]{p[0], p[3], p[2], p[1]};
            for (int i = 0; i < 4; i++) {
                double[] a = p[i], b = p[(i + 1) % 4];
                wall(tex, a[0], a[1], b[0], b[1], y1, y2, 2, 2, false);
            }
            horizontal(tex, y2, p);
        }

        /** A name board whose front faces the direction (fx, fz). */
        private void signFacing(String text, double cx, double y, double cz, double fx, double fz, double width) {
            Texture sg = Textures.sign(text);
            double hw = width / 2, lx = fz, lz = -fx;          // the board's left, as seen by someone facing it
            faces.add(new Face(sg, 512 / width, false,
                    new double[]{cx + lx * hw, y, cz + lz * hw, 0, 0.999}, new double[]{cx - lx * hw, y, cz - lz * hw, 0.999, 0.999},
                    new double[]{cx - lx * hw, y + width / 8, cz - lz * hw, 0.999, 0}, new double[]{cx + lx * hw, y + width / 8, cz + lz * hw, 0, 0}));
        }

        /** V-shaped canteen: two steel-roofed wings meeting at a point, with shops along the outer walls, a bill counter,
         *  an automatic bill kiosk, dining tables, and an open paved courtyard in the mouth of the V. */
        private void addCanteen(double px, double pz) {
            final double phi = Math.toRadians(32), c = Math.cos(phi), sn = Math.sin(phi);
            final double L = 26, W = 8, hOut = 4.6, hIn = 7.0;
            Wing[] wings = {
                new Wing(px, pz, -c, sn, -sn, -c, false),       // north wing (towards the entrance road)
                new Wing(px, pz, -c, -sn, -sn, c, true)};       // south wing (towards the C-Block)
            Object[][][] shops = {
                {{"Tea & Snacks", canopyRed, 8.0}, {"Meals Counter", canopyGold, 16.5}},
                {{"Juice Bar", canopyBlue, 8.0}, {"Stationery Shop", orange, 16.5}}};

            // paved courtyard in the open mouth of the V
            double qx = px - W / sn, exA = px - c * L - sn * W, ezA = pz + sn * L - c * W;
            horizontal(paving, 0.04, new double[]{qx, pz}, new double[]{exA, ezA}, new double[]{exA - 4, ezA},
                    new double[]{exA - 4, 2 * pz - ezA}, new double[]{exA, 2 * pz - ezA});

            for (int wi = 0; wi < 2; wi++) {
                Wing w = wings[wi];
                double lift = wi * 0.012, roofLift = wi * 0.12;
                // paved apron and concrete floor
                horizontal(paving, 0.03 + lift, new double[]{w.x(-1, -1.4), w.z(-1, -1.4)}, new double[]{w.x(L + 1.5, -1.4), w.z(L + 1.5, -1.4)},
                        new double[]{w.x(L + 1.5, W + 2.5), w.z(L + 1.5, W + 2.5)}, new double[]{w.x(-1, W + 2.5), w.z(-1, W + 2.5)});
                horizontal(stone, 0.06 + lift, new double[]{w.x(0, 0), w.z(0, 0)}, new double[]{w.x(L, 0), w.z(L, 0)},
                        new double[]{w.x(L, W), w.z(L, W)}, new double[]{w.x(0, W), w.z(0, W)});
                // sloping steel roof: low on the outer side, high over the open side
                double[] ra = {w.x(0, 0), hOut + roofLift, w.z(0, 0), 0, 0}, rb = {w.x(L, 0), hOut + roofLift, w.z(L, 0), 6, 0},
                        rc = {w.x(L, W), hIn + roofLift, w.z(L, W), 6, 2}, rd = {w.x(0, W), hIn + roofLift, w.z(0, W), 0, 2};
                faces.add(new Face(steel, 10, false, ra, rb, rc, rd));
                faces.add(new Face(concrete, 10, false, rd, rc, rb, ra));
                wingBox(w, orange, 0, -0.1, L, 0.1, hOut + roofLift - 0.4, hOut + roofLift);           // orange fascia on the low edge
                wingBox(w, metal, 0, W - 0.1, L, W + 0.1, hIn + roofLift - 0.25, hIn + roofLift + 0.05); // dark fascia on the high edge
                // outer concrete wall, as in the real canteen
                wingBox(w, concrete, 0, -0.3, L, 0, 0, hOut - 0.3);
                // slim leaning steel columns along the open side
                for (double u : new double[]{2.5, 9, 15.5, 22, 25.8}) {
                    rod(white, w.x(u, W + 0.7), 0, w.z(u, W + 0.7), w.x(u, W - 0.4), hIn + roofLift, w.z(u, W - 0.4), 0.14);
                    obstacles.add(new double[]{w.x(u, W + 0.6), w.z(u, W + 0.6), 0.35});
                }
                // shops along the outer wall
                for (Object[] sh : shops[wi]) {
                    double u = (Double) sh[2];
                    Texture colour = (Texture) sh[1];
                    wingBox(w, colour, u - 2.2, 0, u + 2.2, 1.0, 0, 1.1);                         // counter
                    wingBox(w, wood, u - 2.3, -0.1, u + 2.3, 1.1, 1.1, 1.18);                     // counter top
                    wingBox(w, metal, u - 2.2, -0.2, u + 2.2, -0.1, 1.18, 3.0);                   // shelves behind
                    wingBox(w, colour, u - 2.4, 0, u + 2.4, 1.9, 3.0, 3.15);                      // awning
                    signFacing((String) sh[0], w.x(u, 1.95), 3.2, w.z(u, 1.95), w.nx, w.nz, 4.4);
                    obstacles.add(new double[]{w.x(u - 1.2, 0.6), w.z(u - 1.2, 0.6), 1.1});
                    obstacles.add(new double[]{w.x(u + 1.2, 0.6), w.z(u + 1.2, 0.6), 1.1});
                }
                // dining tables and benches under the roof
                for (double u : new double[]{14.5, 20.5}) {
                    double t = 4.8;
                    wingBox(w, wood, u - 1.1, t - 0.5, u + 1.1, t + 0.5, 0.7, 0.78);
                    wingBox(w, metal, u - 0.9, t - 0.3, u - 0.8, t + 0.3, 0, 0.7);
                    wingBox(w, metal, u + 0.8, t - 0.3, u + 0.9, t + 0.3, 0, 0.7);
                    for (double side : new double[]{-0.95, 0.95}) {
                        wingBox(w, wood, u - 1.1, t + side - 0.17, u + 1.1, t + side + 0.17, 0.42, 0.5);
                        double yaw = Math.atan2(-side * w.nx, -side * w.nz);
                        seats.add(new Seat("canteen bench", w.x(u - 0.5, t + side), 0.5, w.z(u - 0.5, t + side), yaw));
                        seats.add(new Seat("canteen bench", w.x(u + 0.5, t + side), 0.5, w.z(u + 0.5, t + side), yaw));
                    }
                    obstacles.add(new double[]{w.x(u, t), w.z(u, t), 1.1});
                }
                // shade trees round the outside of each wing
                for (double u : new double[]{4, 12, 20, 27}) addTree(w.x(u, -4.5), w.z(u, -4.5));
            }

            // grey wall with the orange accent and banner, closing the point of the V (as in the real canteen)
            box(concrete, px - 6.5, pz - 3.5, px - 6.1, pz + 3.5, 0, 4.4, false);
            box(orange, px - 6.1, pz - 3.5, px - 5.9, pz - 0.9, 0, 3.4, false);
            signFacing("BELIEVE IN THE POSSIBILITIES", px - 6.55, 3.6, pz, -1, 0, 6.4);
            obstacles.add(new double[]{px - 6.3, pz - 2.4, 1.3});
            obstacles.add(new double[]{px - 6.3, pz, 1.3});
            obstacles.add(new double[]{px - 6.3, pz + 2.4, 1.3});

            // bill counter, facing the courtyard
            double bx = px - 10.2, bz = pz;
            box(orange, bx - 1.0, bz - 2.2, bx + 1.0, bz + 2.2, 0, 1.15, false);
            box(wood, bx - 1.1, bz - 2.3, bx + 1.1, bz + 2.3, 1.15, 1.23, false);
            box(lampGlass, bx - 0.3, bz - 0.5, bx + 0.1, bz + 0.5, 1.23, 1.75, true);          // cash-register screen
            for (double dz : new double[]{-2.1, 2.1}) box(metal, bx - 1.1, bz + dz - 0.05, bx - 1.0, bz + dz + 0.05, 1.23, 3.05, false);
            signFacing("BILL COUNTER", bx - 1.15, 2.6, bz, -1, 0, 3.6);
            obstacles.add(new double[]{bx, bz - 1.2, 1.4});
            obstacles.add(new double[]{bx, bz + 1.2, 1.4});

            // automatic bill generator kiosk (press B next to it)
            double kx = KIOSK_X, kz = KIOSK_Z;
            box(metal, kx - 0.3, kz - 0.45, kx + 0.3, kz + 0.45, 0, 1.5, false);
            box(lampGlass, kx - 0.34, kz - 0.38, kx - 0.3, kz + 0.38, 0.95, 1.45, true);        // glowing touch screen
            box(orange, kx - 0.35, kz - 0.5, kx + 0.35, kz + 0.5, 1.5, 1.62, false);
            signFacing("AUTO BILL - PRESS B", kx - 0.4, 1.75, kz, -1, 0, 1.6);
            obstacles.add(new double[]{kx, kz, 0.7});

            // courtyard: patio tables and a few trees in the mouth of the V
            addMeetUp(px - 24, pz, true);
            addMeetUp(px - 24, pz - 9, false);
            addMeetUp(px - 24, pz + 9, false);
            addTree(px - 33, pz - 8); addTree(px - 33, pz + 8); addTree(px + 5, pz - 4); addTree(px + 5, pz + 4);
        }

        private void addMeetUp(double cx, double cz, boolean umbrella) {
            discAt(paving, cx, cz, 3.8, 0.03);
            ringAt(wood, cx, cz, 0.75, 0.0, 0.8);
            discAt(wood, cx, cz, 0.8, 0.8);
            for (int k = 0; k < 4; k++) {
                double a = k * Math.PI / 2, bx = cx + Math.cos(a) * 2.4, bz = cz + Math.sin(a) * 2.4;
                if (k % 2 == 0) box(wood, bx - 0.3, bz - 1.0, bx + 0.3, bz + 1.0, 0.45, 0.58, false);
                else box(wood, bx - 1.0, bz - 0.3, bx + 1.0, bz + 0.3, 0.45, 0.58, false);
                seats.add(new Seat("meet-up bench", bx, 0.58, bz, Math.atan2(cx - bx, cz - bz)));
            }
            if (umbrella) {
                box(metal, cx - 0.05, cz - 0.05, cx + 0.05, cz + 0.05, 0.8, 2.9, false);
                for (int i = 0; i < 8; i++) {
                    double a = i * Math.PI / 4, b = (i + 1) * Math.PI / 4;
                    faces.add(new Face(i % 2 == 0 ? canopyRed : canopyGold, 16, false,
                            new double[]{cx, 3.3, cz, 0.5, 0}, new double[]{cx + Math.cos(a) * 2.3, 2.7, cz + Math.sin(a) * 2.3, 0, 1},
                            new double[]{cx + Math.cos(b) * 2.3, 2.7, cz + Math.sin(b) * 2.3, 1, 1}));
                }
            }
            obstacles.add(new double[]{cx, cz, 1.0});
        }

        private void addFountain() {
            ring(stone, 4.2, 0, 0.8);
            disc(water, 4.15, 0.6);
            ring(stone, 0.55, 0.6, 2.0);
            ring(stone, 1.5, 2.0, 2.35);
            disc(water, 1.45, 2.36);
        }

        private void addLamp(double x, double z) {
            lamps.add(new double[]{x, z});
            box(metal, x - 0.09, z - 0.09, x + 0.09, z + 0.09, 0, 3.8, false);
            box(lampGlass, x - 0.28, z - 0.28, x + 0.28, z + 0.28, 3.8, 4.3, true);
            box(metal, x - 0.38, z - 0.38, x + 0.38, z + 0.38, 4.3, 4.45, false);
        }

        private void addBench(double x, double z) {
            box(wood, x - 1.2, z - 0.35, x + 1.2, z + 0.35, 0.45, 0.58, false);
            double back = z > 0 ? 0.3 : -0.38;
            box(wood, x - 1.2, z + back, x + 1.2, z + back + 0.08, 0.7, 1.2, false);
            for (double s : new double[]{-1.05, 0.95})
                box(metal, x + s, z - 0.3, x + s + 0.1, z + 0.3, 0, 0.45, false);

            double yaw = z > 0 ? Math.PI : 0;
            seats.add(new Seat("Campus Bench", x - 0.6, 0.58, z, yaw));
            seats.add(new Seat("Campus Bench", x + 0.6, 0.58, z, yaw));
        }

        /** A flat name board between two heights, facing east or west. */
        private void board(Texture t, double x, double zFrom, double zTo, double y1, double y2) {
            faces.add(new Face(t, 512 / Math.abs(zTo - zFrom), false,
                    new double[]{x, y1, zFrom, 0, 0.999}, new double[]{x, y1, zTo, 0.999, 0.999},
                    new double[]{x, y2, zTo, 0.999, 0}, new double[]{x, y2, zFrom, 0, 0}));
        }

        private void addMainGate(double x) {
            for (double z : new double[]{-6.2, 6.2}) {
                box(compound, x - 0.8, z - 0.8, x + 0.8, z + 0.8, 0, 6.2, false);
                box(maroon, x - 0.95, z - 0.95, x + 0.95, z + 0.95, 6.2, 7.6, false);
                box(lampGlass, x - 0.25, z - 0.25, x + 0.25, z + 0.25, 7.6, 8.1, true);
                obstacles.add(new double[]{x, z, 1.5});
            }
            // Security cabin beside the gate
            box(compound, x + 1.5, -10.5, x + 4.5, -7.2, 0, 3.0, false);
            box(maroon, x + 1.3, -10.7, x + 4.7, -7.0, 3.0, 3.4, false);
            obstacles.add(new double[]{x + 3.0, -8.8, 2.2});

            box(maroon, x - 0.35, -5.4, x + 0.35, 5.4, 5.3, 7.1, false);
            Texture name = Textures.sign("Rajalakshmi Institute of Technology");
            board(name, x + 0.42, -5.3, 5.3, 5.5, 6.9);                 // seen from inside
            board(name, x - 0.42, 5.3, -5.3, 5.5, 6.9);                 // seen from the highway

            // Wing walls joining the recessed front gate pillars to the outer compound wall at x = -70
            wall(compound, x, 6.2, x - 10, 7.0, 0, 2.0, 2, 2, false);
            wall(maroon, x, 6.2, x - 10, 7.0, 2.0, 2.35, 2, 2, false);
            wall(compound, x, -6.2, x - 10, -7.0, 0, 2.0, 2, 2, false);
            wall(maroon, x, -6.2, x - 10, -7.0, 2.0, 2.35, 2, 2, false);
        }

        static final double BACK_WALL_HEIGHT = 0.5;   // change this to raise or lower the back wall

        /** Streetlamps along the bypass road, palms on the far side and benches that look over the low wall. */
        private void addRiverside() {
            for (int z = -72; z <= 72; z += 9) {
                double centre = Renderer.BYPASS_X;
                addTree(centre + Renderer.RIVER_HALF_WIDTH + 4.5 + Math.abs(z % 4), z);
            }
        }

        /** Gate in the north wall, the hostel yard beyond it, and lamps along the walkway. */
        private void addHostelArea() {
            double x = HOSTEL_X, z = 70;
            for (double side : new double[]{-4.5, 4.5}) {
                box(compound, x + side - 0.6, z - 0.6, x + side + 0.6, z + 0.6, 0, 4.4, false);
                box(maroon, x + side - 0.75, z - 0.75, x + side + 0.75, z + 0.75, 4.4, 5.4, false);
                box(lampGlass, x + side - 0.22, z - 0.22, x + side + 0.22, z + 0.22, 5.4, 5.85, true);
                obstacles.add(new double[]{x + side, z, 1.1});
            }
            box(maroon, x - 3.9, z - 0.25, x + 3.9, z + 0.25, 3.7, 5.0, false);
            Texture name = Textures.sign("Hostel Gate");
            for (double face : new double[]{-0.3, 0.3}) {          // readable from both sides
                double left = face < 0 ? x - 3.6 : x + 3.6, right = 2 * x - left;
                faces.add(new Face(name, 512 / 7.2, false,
                        new double[]{left, 3.85, z + face, 0, 0.999}, new double[]{right, 3.85, z + face, 0.999, 0.999},
                        new double[]{right, 4.85, z + face, 0.999, 0}, new double[]{left, 4.85, z + face, 0, 0}));
            }
            for (double lz : new double[]{22, 46, 62}) addLamp(x - 3.4, lz);
            addLamp(x - 7, 77);
            addLamp(x + 7, 77);
            addBench(x - 13, 77);
            addBench(x + 13, 77);
            for (double side : new double[]{-18, 18}) {
                addTree(x + side, 80);
                addTree(x + side, 94);
            }
        }

        /** Boundary wall with an opening for the gate on the west side. */
        private void addCompoundWall(double e) {
            double n = 88;                                  // north wall sits further back, behind the back row of buildings
            double[][] parts = {{-e, n, e, n},
                    {e, -e, -e, -e}, {-e, -e, -e, -7}, {-e, 7, -e, n}};
            for (double[] p : parts) {
                int pieces = (int) Math.ceil(Math.hypot(p[2] - p[0], p[3] - p[1]) / 14);
                for (int i = 0; i < pieces; i++) {
                    double ax = p[0] + (p[2] - p[0]) * i / pieces, az = p[1] + (p[3] - p[1]) * i / pieces;
                    double bx = p[0] + (p[2] - p[0]) * (i + 1) / pieces, bz = p[1] + (p[3] - p[1]) * (i + 1) / pieces;
                    boolean back = p[0] == e && p[2] == e;       // east wall, facing the bypass road
                    double height = back ? BACK_WALL_HEIGHT : 2.0, cap = back ? 0.12 : 0.35;
                    wall(compound, ax, az, bx, bz, 0, height, 2, 2, false);
                    wall(maroon, ax, az, bx, bz, height, height + cap, 2, 2, false);
                }
            }
        }

        private void addSportsGround(double cx, double cz) {
            flat(sand, cx - 11, cz - 9, cx + 11, cz + 9, 0.02);
            flat(white, cx - 8, cz + 4.2, cx + 8, cz + 4.35, 0.04);    // court lines
            flat(white, cx - 8, cz - 4.35, cx + 8, cz - 4.2, 0.04);
            for (double side : new double[]{-10, 10}) {                 // goal posts
                double x = cx + side;
                for (double z : new double[]{cz - 3, cz + 3}) {
                    box(white, x - 0.1, z - 0.1, x + 0.1, z + 0.1, 0, 2.5, false);
                    obstacles.add(new double[]{x, z, 0.4});
                }
                box(white, x - 0.1, cz - 3, x + 0.1, cz + 3, 2.4, 2.6, false);
            }
            for (double z : new double[]{cz - 4, cz + 4}) {             // volleyball net
                box(metal, cx - 0.08, z - 0.08, cx + 0.08, z + 0.08, 0, 2.5, false);
                obstacles.add(new double[]{cx, z, 0.4});
            }
            for (double y = 1.6; y <= 2.4; y += 0.2) box(white, cx - 0.02, cz - 4, cx + 0.02, cz + 4, y, y + 0.03, false);
        }

        private void addGazebo(double cx, double cz) {
            ringAt(stone, cx, cz, 4.3, 0, 0.28);
            discAt(wood, cx, cz, 4.25, 0.28);

            ringAt(stone, cx, cz, 0.95, 0.28, 0.88);
            discAt(wood, cx, cz, 0.95, 0.89);
            obstacles.add(new double[]{cx, cz, 1.15});

            box(lampGlass, cx - 0.22, cz - 0.22, cx + 0.22, cz + 0.22, 2.7, 3.1, true);
            box(metal, cx - 0.04, cz - 0.04, cx + 0.04, cz + 0.04, 3.1, 4.4, false);

            for (int i = 0; i < 8; i++) {
                double a = i * Math.PI / 4;
                double px = cx + Math.cos(a) * 3.8, pz = cz + Math.sin(a) * 3.8;
                box(wood, px - 0.12, pz - 0.12, px + 0.12, pz + 0.12, 0.28, 3.2, false);
                obstacles.add(new double[]{px, pz, 0.35});

                if (i > 0) {
                    double prevA = (i - 1) * Math.PI / 4;
                    double mx = cx + Math.cos((a + prevA) / 2) * 3.65;
                    double mz = cz + Math.sin((a + prevA) / 2) * 3.65;
                    box(wood, mx - 0.22, mz - 0.22, mx + 0.22, mz + 0.22, 0.28, 0.95, false);

                    double bx = cx + Math.cos((a + prevA) / 2) * 2.9;
                    double bz = cz + Math.sin((a + prevA) / 2) * 2.9;
                    box(wood, bx - 0.35, bz - 0.35, bx + 0.35, bz + 0.35, 0.28, 0.55, false);
                    double faceCenter = Math.atan2(cx - bx, cz - bz);
                    seats.add(new Seat("Gazebo Bench", bx, 0.55, bz, faceCenter));
                }
            }

            for (int i = 0; i < 8; i++) {
                double a1 = i * Math.PI / 4, a2 = (i + 1) * Math.PI / 4;
                double x1 = cx + Math.cos(a1) * 4.4, z1 = cz + Math.sin(a1) * 4.4;
                double x2 = cx + Math.cos(a2) * 4.4, z2 = cz + Math.sin(a2) * 4.4;
                faces.add(new Face(tiles, 32, false,
                        new double[]{x1, 3.2, z1, 0, 4}, new double[]{x2, 3.2, z2, 4, 4},
                        new double[]{cx, 4.6, cz, 2, 0}));
            }

            Texture sign = Textures.sign("Student Gazebo");
            faces.add(new Face(sign, 512 / 3.0, false,
                    new double[]{cx + 3.8, 2.9, cz - 1.2, 0, 0.999}, new double[]{cx + 3.8, 2.9, cz + 1.2, 0.999, 0.999},
                    new double[]{cx + 3.8, 3.4, cz + 1.2, 0.999, 0}, new double[]{cx + 3.8, 3.4, cz - 1.2, 0, 0}));
        }

        private void addCafePatio(double cx, double cz) {
            box(stone, cx - 7.5, cz - 6.5, cx + 7.5, cz + 6.5, 0, 0.12, false);
            flat(paving, cx - 7.3, cz - 6.3, cx + 7.3, cz + 6.3, 0.12);

            box(stone, cx - 7.5, cz - 6.5, cx + 7.5, cz - 6.0, 0.12, 0.55, false);
            box(stone, cx - 7.5, cz + 6.0, cx + 7.5, cz + 6.5, 0.12, 0.55, false);
            box(stone, cx + 7.0, cz - 6.0, cx + 7.5, cz + 6.0, 0.12, 0.55, false);

            double[][] tables = {{-3.2, 0}, {3.2, 0}, {0, -3.2}};
            Texture[] canopies = {canopyRed, canopyBlue, canopyGold};

            for (int i = 0; i < tables.length; i++) {
                double tx = cx + tables[i][0], tz = cz + tables[i][1];
                Texture cTex = canopies[i % canopies.length];

                box(wood, tx - 0.75, tz - 0.75, tx + 0.75, tz + 0.75, 0.72, 0.78, false);
                box(metal, tx - 0.08, tz - 0.08, tx + 0.08, tz + 0.08, 0.12, 0.72, false);
                box(metal, tx - 0.04, tz - 0.04, tx + 0.04, tz + 0.04, 0.78, 2.7, false);
                obstacles.add(new double[]{tx, tz, 0.95});

                double uW = 1.6, uH = 2.1, uTop = 2.8;
                faces.add(new Face(cTex, 16, false,
                        new double[]{tx - uW, uH, tz - uW, 0, 3}, new double[]{tx + uW, uH, tz - uW, 3, 3}, new double[]{tx, uTop, tz, 1.5, 0}));
                faces.add(new Face(cTex, 16, false,
                        new double[]{tx + uW, uH, tz - uW, 0, 3}, new double[]{tx + uW, uH, tz + uW, 3, 3}, new double[]{tx, uTop, tz, 1.5, 0}));
                faces.add(new Face(cTex, 16, false,
                        new double[]{tx + uW, uH, tz + uW, 0, 3}, new double[]{tx - uW, uH, tz + uW, 3, 3}, new double[]{tx, uTop, tz, 1.5, 0}));
                faces.add(new Face(cTex, 16, false,
                        new double[]{tx - uW, uH, tz + uW, 0, 3}, new double[]{tx - uW, uH, tz - uW, 3, 3}, new double[]{tx, uTop, tz, 1.5, 0}));

                double[][] chairOffsets = {{0, 1.25, Math.PI}, {0, -1.25, 0}, {1.25, 0, -Math.PI / 2}, {-1.25, 0, Math.PI / 2}};
                for (double[] ch : chairOffsets) {
                    double chX = tx + ch[0], chZ = tz + ch[1];
                    box(wood, chX - 0.25, chZ - 0.25, chX + 0.25, chZ + 0.25, 0.12, 0.5, false);
                    box(wood, chX - 0.22, chZ - 0.22, chX + 0.22, chZ + 0.22, 0.5, 0.88, false);
                    seats.add(new Seat("Cafe Patio Chair", chX, 0.5, chZ, ch[2]));
                }
            }
        }

        private void addAmphitheatre(double cx, double cz) {
            double stageZ = cz - 5.5;
            ringAt(stone, cx, stageZ, 3.8, 0, 0.4);
            discAt(stone, cx, stageZ, 3.75, 0.4);

            box(stone, cx - 4.5, stageZ - 2.8, cx + 4.5, stageZ - 2.2, 0, 3.2, false);
            box(wood, cx - 4.2, stageZ - 2.2, cx + 4.2, stageZ - 0.8, 3.0, 3.2, false);
            box(wood, cx - 0.4, stageZ - 0.6, cx + 0.4, stageZ, 0.4, 1.25, false);
            obstacles.add(new double[]{cx, stageZ, 1.5});
            obstacles.add(new double[]{cx, stageZ - 2.5, 2.5});

            addLamp(cx - 3.8, stageZ);
            addLamp(cx + 3.8, stageZ);

            double[] radii = {6.2, 8.8, 11.4};
            for (int k = 0; k < radii.length; k++) {
                double r = radii[k], y = (k + 1) * 0.42;
                int steps = 7;
                for (int s = 0; s < steps; s++) {
                    double a1 = Math.PI * 0.16 + s * (Math.PI * 0.68 / steps);
                    double a2 = a1 + (Math.PI * 0.64 / steps);
                    double x1 = cx + Math.cos(a1) * r, z1 = stageZ + Math.sin(a1) * r;
                    double x2 = cx + Math.cos(a2) * r, z2 = stageZ + Math.sin(a2) * r;

                    wall(stone, x1, z1, x2, z2, 0, y, 2, 1, false);
                    box(concrete, Math.min(x1, x2) - 0.2, Math.min(z1, z2) - 0.2,
                            Math.max(x1, x2) + 0.2, Math.max(z1, z2) + 0.2, y - 0.08, y, false);

                    double midX = (x1 + x2) / 2, midZ = (z1 + z2) / 2;
                    double toStage = Math.atan2(cx - midX, stageZ - midZ);
                    seats.add(new Seat("Amphitheatre Tier " + (k + 1), midX, y, midZ, toStage));
                }
            }
        }

        private void addZenGarden(double cx, double cz) {
            discAt(paving, cx, cz, 4.2, 0.06);
            ringAt(stone, cx, cz, 4.25, 0, 0.08);

            ringAt(stone, cx, cz, 0.65, 0.06, 0.7);
            discAt(water, cx, cz, 0.62, 0.65);
            obstacles.add(new double[]{cx, cz, 0.9});

            addOrientedBench(cx - 2.2, cz, Math.PI / 2, "Zen Garden Bench");
            addOrientedBench(cx + 2.2, cz, -Math.PI / 2, "Zen Garden Bench");

            addTree(cx - 3.8, cz + 3.2);
            addTree(cx + 3.8, cz + 3.2);
            addTree(cx, cz + 4.5);
        }

        private void addOrientedBench(double x, double z, double yaw, String name) {
            box(wood, x - 0.35, z - 1.1, x + 0.35, z + 1.1, 0.45, 0.58, false);
            box(wood, x - 0.42, z - 1.1, x - 0.35, z + 1.1, 0.58, 1.15, false);
            seats.add(new Seat(name, x, 0.58, z - 0.45, yaw));
            seats.add(new Seat(name, x, 0.58, z + 0.45, yaw));
        }
    }

    // =====================================================================
    //  Wozniak Auditorium interior: tiered seating, central stairs, tall windows
    // =====================================================================
    static class Hall {
        static final int ROWS = 12, CHAIRS = 6;
        static final double DEPTH = 1.05, RISE = 0.27, AISLE = 1.0, WALL = 5.75, CEILING = 7.4;
        static final double FRONT = -9.5, END = ROWS * DEPTH, BACK = END + 1.9;
        static final double STAND_EYE = 1.65;
        static final double STAGE_EDGE = -5.0, STAGE = 0.8, TREAD = 0.4, STEPS_HALF = 1.3;

        final List<Face> faces = new ArrayList<>();
        final List<Seat> seats = new ArrayList<>();

        private final Texture planks = planks(), curtain = curtain(), cloth = Textures.plain(0x7C2338, 5);
        private final Texture wall = Textures.plain(0xE4DCC2, 3), floor = Textures.plain(0x8E8C86, 13),
                riser = Textures.plain(0x77756F, 10), step = darkStone(), nosing = Textures.plain(0x6B6E70, 12),
                purple = Textures.plain(0x7C3866, 7), purpleDark = Textures.plain(0x612A50, 6),
                frame = Textures.plain(0x1C1B1F, 4), tablet = Textures.plain(0xF0EFEA, 3),
                beam = Textures.plain(0xD3C9AC, 3), ceiling = Textures.plain(0xF1EFE6, 2),
                light = Textures.plain(0xFFFDF2, 0), door = Textures.plain(0x6B4428, 8),
                red = Textures.plain(0xB4362A, 5), screen = Textures.plain(0xF7F8FA, 1),
                window = windowView(), board = Textures.sign("WOZNIAK AUDITORIUM");

        Hall() {
            shell();
            tiers();
            chairs();
            windows();
            frontAndBack();
            stage();
        }

        /** Height of the floor under a point: flat front, one tier per row, two steps per tier in the aisle. */
        static double floorY(double x, double z) {
            if (z < STAGE_EDGE) return STAGE;
            if (z < 0) { // three steps lead down from the middle of the stage
                int k = (int) ((z - STAGE_EDGE) / TREAD);
                return Math.abs(x) < STEPS_HALF && k < 3 ? STAGE - STAGE / 4 * (k + 1) : 0;
            }
            if (z >= END) return RISE * ROWS;
            int row = (int) (z / DEPTH);
            if (Math.abs(x) < AISLE && z - row * DEPTH < DEPTH / 2) return RISE * (row + 0.5);
            return RISE * (row + 1);
        }

        /** Where the explorer may walk: the front floor, the central stairs and the landing at the back. */
        static boolean walkable(double x, double z) {
            if (z < FRONT + 0.6 || z > BACK - 0.5 || Math.abs(x) > WALL - 0.4) return false;
            if (x > 2.6 && x < 4.1 && z > -7.0 && z < -5.8) return false;  // lectern
            if (x > -4.6 && x < -1.6 && z > -8.5 && z < -7.1) return false; // table
            // the stage can only be climbed by its steps
            if (z > STAGE_EDGE - 0.35 && z < STAGE_EDGE + 0.3 && Math.abs(x) > STEPS_HALF - 0.2) return false;
            if (z > STAGE_EDGE && z < STAGE_EDGE + 3 * TREAD && Math.abs(x) > STEPS_HALF - 0.2
                    && Math.abs(x) < STEPS_HALF + 0.25) return false;
            return z < -0.1 || z > END + 0.05 || Math.abs(x) < AISLE - 0.25;
        }

        private void shell() {
            flat(floor, -WALL, WALL, FRONT, 0, 0);
            flat(floor, -WALL, WALL, END, BACK, RISE * ROWS);
            side(wall, -WALL, FRONT, BACK, 0, CEILING);
            side(wall, WALL, FRONT, BACK, 0, CEILING);
            across(wall, FRONT, -WALL, WALL, 0, CEILING);
            across(wall, BACK, -WALL, WALL, 0, CEILING);
            flat(ceiling, -WALL, WALL, FRONT, BACK, CEILING);
            for (double z = FRONT + 2; z < BACK - 1; z += 3.4)
                for (double x : new double[]{-3.2, 3.2})
                    flat(light, x - 0.8, x + 0.8, z, z + 0.35, CEILING - 0.02);
            // switch boxes and conduit on the plain left wall
            for (int i = 1; i < ROWS; i += 3) {
                double z = i * DEPTH, y = RISE * (i + 1) + 1.15;
                side(tablet, -WALL + 0.03, z, z + 0.28, y, y + 0.2);
                side(frame, -WALL + 0.04, z + 0.1, z + 0.18, y + 0.04, y + 0.12);
            }
            side(red, -WALL + 0.03, END + 0.8, END + 0.95, RISE * ROWS + 0.5, CEILING - 0.4);
        }

        private void tiers() {
            for (int i = 0; i < ROWS; i++) {
                double z = i * DEPTH, mid = z + DEPTH / 2, low = RISE * i, high = RISE * (i + 1);
                for (int sign = -1; sign <= 1; sign += 2) {
                    double a = Math.min(sign * AISLE, sign * WALL), b = Math.max(sign * AISLE, sign * WALL);
                    flat(floor, a, b, z, z + DEPTH, high);
                    across(riser, z, a, b, low, high);
                    across(nosing, z - 0.005, a, b, high - 0.035, high);
                    side(riser, sign * AISLE, z, mid, low + RISE / 2, high);
                }
                // two dark stone steps per tier
                for (int k = 0; k < 2; k++) {
                    double from = z + k * DEPTH / 2, top = low + RISE / 2 * (k + 1);
                    flat(step, -AISLE, AISLE, from, from + DEPTH / 2, top);
                    across(frame, from, -AISLE, AISLE, top - RISE / 2, top);
                    across(nosing, from - 0.006, -AISLE, AISLE, top - 0.028, top);
                    flat(nosing, -AISLE, AISLE, from, from + 0.05, top + 0.003);
                }
            }
        }

        private void chairs() {
            Random r = new Random(7);
            for (int i = 0; i < ROWS; i++) {
                double y = RISE * (i + 1), z = i * DEPTH + 0.56;
                for (int sign = -1; sign <= 1; sign += 2)
                    for (int k = 0; k < CHAIRS; k++) {
                        double x = sign * (1.38 + 0.74 * k);
                        double turn = (r.nextDouble() - 0.5) * 0.16;
                        chair(x, y, z + (r.nextDouble() - 0.5) * 0.06, turn);
                        seats.add(new Seat("auditorium chair, row " + (char) ('A' + i), x, y + 0.5, z, Math.PI));
                    }
            }
        }

        /** One chair facing the stage (-z): black tube frame, purple seat and back, white writing tablet. */
        private void chair(double x, double y, double z, double turn) {
            double c = Math.cos(turn), s = Math.sin(turn);
            // seat cushion and its front edge
            part(purple, x, y, z, c, s, new double[][]{{-0.24, 0.47, -0.22}, {0.24, 0.47, -0.22},
                    {0.24, 0.47, 0.19}, {-0.24, 0.47, 0.19}});
            part(purpleDark, x, y, z, c, s, new double[][]{{-0.24, 0.41, -0.22}, {0.24, 0.41, -0.22},
                    {0.24, 0.47, -0.22}, {-0.24, 0.47, -0.22}});
            // rounded backrest, leaning slightly back
            part(purple, x, y, z, c, s, new double[][]{{-0.19, 0.60, 0.22}, {0.19, 0.60, 0.22},
                    {0.25, 0.68, 0.235}, {0.24, 0.86, 0.265}, {0.15, 0.94, 0.28}, {-0.15, 0.94, 0.28},
                    {-0.24, 0.86, 0.265}, {-0.25, 0.68, 0.235}});
            // back supports and four legs
            for (int e = -1; e <= 1; e += 2) {
                double a = e * 0.22;
                part(frame, x, y, z, c, s, new double[][]{{a - 0.018, 0.0, 0.25}, {a + 0.018, 0.0, 0.25},
                        {a + 0.018, 0.72, 0.245}, {a - 0.018, 0.72, 0.245}});
                part(frame, x, y, z, c, s, new double[][]{{a - 0.018, 0.0, -0.2}, {a + 0.018, 0.0, -0.2},
                        {a + 0.018, 0.43, -0.2}, {a - 0.018, 0.43, -0.2}});
                part(frame, x, y, z, c, s, new double[][]{{a, 0.43, -0.22}, {a, 0.38, -0.22},
                        {a, 0.38, 0.25}, {a, 0.43, 0.25}});
            }
            // arm and writing tablet on the sitter's right
            part(frame, x, y, z, c, s, new double[][]{{-0.29, 0.43, 0.02}, {-0.26, 0.43, 0.02},
                    {-0.26, 0.69, -0.14}, {-0.29, 0.69, -0.14}});
            part(frame, x, y, z, c, s, new double[][]{{-0.29, 0.66, -0.14}, {-0.29, 0.69, -0.14},
                    {-0.29, 0.69, 0.25}, {-0.29, 0.66, 0.25}});
            part(tablet, x, y, z, c, s, new double[][]{{-0.35, 0.70, -0.42}, {-0.04, 0.70, -0.45},
                    {0.07, 0.70, -0.34}, {0.03, 0.70, -0.16}, {-0.35, 0.70, -0.10}});
        }

        private void part(Texture t, double x, double y, double z, double c, double s, double[][] local) {
            double[][] v = new double[local.length][];
            for (int i = 0; i < v.length; i++) {
                double lx = local[i][0], lz = local[i][2];
                v[i] = new double[]{x + lx * c + lz * s, y + local[i][1], z - lx * s + lz * c,
                        lx + 0.5, local[i][1]};
            }
            faces.add(new Face(t, 64, false, v));
        }

        /** Right-hand wall: tall grey-framed windows above and below a projecting ledge. */
        private void windows() {
            double x = WALL - 0.03;
            for (double z = FRONT + 0.7; z + 2.1 < BACK; z += 2.55) {
                double end = z + 2.1;
                pane(x, z, end, 4.65, 4.65, 6.95);
                double low = floorY(WALL, z) + 0.95, high = floorY(WALL, end) + 0.95;
                if (4.0 - low > 0.35) pane(x, z, end, low, Math.min(high, 3.85), 4.0);
            }
            double edge = WALL - 0.32;
            side(beam, edge, FRONT, BACK, 4.12, 4.5);
            flat(beam, edge, WALL, FRONT, BACK, 4.5);
            flat(riser, edge, WALL, FRONT, BACK, 4.12);
            for (double z = FRONT + 0.7 + 2.1 + 0.08; z < BACK; z += 2.55)
                side(beam, WALL - 0.12, z, z + 0.29, floorY(WALL, z), CEILING);
        }

        private void pane(double x, double z1, double z2, double y1, double y2, double top) {
            faces.add(new Face(window, 120, true, new double[]{x, y1, z1, 0, 0.999},
                    new double[]{x, y2, z2, 0.999, 0.999}, new double[]{x, top, z2, 0.999, 0},
                    new double[]{x, top, z1, 0, 0}));
        }

        private void frontAndBack() {
            // front: screen, name board, lectern and two exit doors
            double f = FRONT + 0.03;
            across(frame, f, -2.9, 2.9, 2.05, 5.05);
            across(screen, f + 0.01, -2.8, 2.8, 2.15, 4.95);
            faces.add(new Face(board, 100, false, new double[]{2.8, 5.25, f, 0, 0.999},
                    new double[]{-2.8, 5.25, f, 0.999, 0.999}, new double[]{-2.8, 5.95, f, 0.999, 0},
                    new double[]{2.8, 5.95, f, 0, 0}));
            across(door, f, -4.7, -3.5, STAGE, STAGE + 2.4);
            across(door, f, 3.5, 4.7, STAGE, STAGE + 2.4);
            // back: doors on the landing and small high windows
            double b = BACK - 0.03, y = RISE * ROWS;
            for (double x : new double[]{-4.4, 3.2}) {
                across(frame, b, x - 0.08, x + 1.28, y, y + 2.45);
                across(door, b - 0.01, x, x + 1.2, y, y + 2.36);
            }
            for (double x = -2.4; x < 2; x += 1.7)
                faces.add(new Face(window, 120, true, new double[]{x, y + 2.7, b, 0, 0.999},
                        new double[]{x + 1.3, y + 2.7, b, 0.999, 0.999},
                        new double[]{x + 1.3, y + 3.6, b, 0.999, 0}, new double[]{x, y + 3.6, b, 0, 0}));
        }

        /** Raised wooden stage with steps, curtains, a lectern and a draped table. */
        private void stage() {
            flat(planks, -WALL, WALL, FRONT, STAGE_EDGE, STAGE);
            for (int sign = -1; sign <= 1; sign += 2) {
                double a = Math.min(sign * STEPS_HALF, sign * WALL), b = Math.max(sign * STEPS_HALF, sign * WALL);
                across(door, STAGE_EDGE, a, b, 0, STAGE);
                across(nosing, STAGE_EDGE + 0.006, a, b, STAGE - 0.07, STAGE);
            }
            across(frame, STAGE_EDGE, -STEPS_HALF, STEPS_HALF, STAGE - STAGE / 4, STAGE);
            for (int k = 0; k < 3; k++) {
                double from = STAGE_EDGE + k * TREAD, top = STAGE - STAGE / 4 * (k + 1);
                flat(step, -STEPS_HALF, STEPS_HALF, from, from + TREAD, top);
                flat(nosing, -STEPS_HALF, STEPS_HALF, from + TREAD - 0.05, from + TREAD, top + 0.003);
                across(frame, from + TREAD, -STEPS_HALF, STEPS_HALF, top - STAGE / 4, top);
                side(riser, -STEPS_HALF, from, from + TREAD, 0, top);
                side(riser, STEPS_HALF, from, from + TREAD, 0, top);
            }
            // pleated curtains at both ends and a valance along the top
            double c = FRONT + 0.25;
            for (double x : new double[]{-WALL, WALL - 0.95})
                drape(c, x, x + 0.95, STAGE, 6.35);
            drape(c + 0.05, -WALL, WALL, 6.25, CEILING);
            // lectern
            box(door, 2.9, 3.8, -6.7, -6.15, STAGE, STAGE + 1.15);
            flat(frame, 2.85, 3.85, -6.75, -6.1, STAGE + 1.16);
            box(frame, 3.32, 3.38, -6.45, -6.39, STAGE + 1.15, STAGE + 1.5);
            // table with a cloth and two chairs behind it, facing the audience
            box(cloth, -4.3, -1.9, -7.9, -7.3, STAGE, STAGE + 0.78);
            flat(tablet, -4.3, -1.9, -7.9, -7.3, STAGE + 0.79);
            for (double x : new double[]{-3.7, -2.5}) {
                box(purpleDark, x - 0.28, x + 0.28, -8.45, -8.38, STAGE + 0.45, STAGE + 1.25);
                flat(purple, x - 0.28, x + 0.28, -8.4, -7.95, STAGE + 0.47);
            }
        }

        private void drape(double z, double x1, double x2, double y1, double y2) {
            faces.add(new Face(curtain, 64, false, new double[]{x1, y1, z, x1, 0},
                    new double[]{x2, y1, z, x2, 0}, new double[]{x2, y2, z, x2, 0.999},
                    new double[]{x1, y2, z, x1, 0.999}));
        }

        private static Texture planks() {
            BufferedImage im = Textures.noisy(128, 0xA9784A, 7);
            Graphics2D g = im.createGraphics();
            g.setColor(new Color(0x6E4A2C));
            for (int x = 0; x < 128; x += 16) {
                g.fillRect(x, 0, 1, 128);
                g.fillRect(x, (x * 5) % 128, 16, 1);
            }
            g.dispose();
            return new Texture(im);
        }

        private static Texture curtain() {
            BufferedImage im = Textures.blank(64, 64);
            for (int x = 0; x < 64; x++) {
                double fold = 0.78 + 0.22 * Math.sin(x * Math.PI * 4 / 32.0);
                int rgb = 0xFF000000 | (int) (128 * fold) << 16 | (int) (28 * fold) << 8 | (int) (46 * fold);
                for (int y = 0; y < 64; y++) im.setRGB(x, y, rgb);
            }
            return new Texture(im);
        }

        // ---- simple building blocks (texture repeats every two metres) ----
        private void flat(Texture t, double x1, double x2, double z1, double z2, double y) {
            faces.add(new Face(t, 32, false, new double[]{x1, y, z1, x1 / 2, z1 / 2},
                    new double[]{x2, y, z1, x2 / 2, z1 / 2}, new double[]{x2, y, z2, x2 / 2, z2 / 2},
                    new double[]{x1, y, z2, x1 / 2, z2 / 2}));
        }

        private void side(Texture t, double x, double z1, double z2, double y1, double y2) {
            faces.add(new Face(t, 32, false, new double[]{x, y1, z1, z1 / 2, -y1 / 2},
                    new double[]{x, y1, z2, z2 / 2, -y1 / 2}, new double[]{x, y2, z2, z2 / 2, -y2 / 2},
                    new double[]{x, y2, z1, z1 / 2, -y2 / 2}));
        }

        private void across(Texture t, double z, double x1, double x2, double y1, double y2) {
            faces.add(new Face(t, 32, false, new double[]{x1, y1, z, x1 / 2, -y1 / 2},
                    new double[]{x2, y1, z, x2 / 2, -y1 / 2}, new double[]{x2, y2, z, x2 / 2, -y2 / 2},
                    new double[]{x1, y2, z, x1 / 2, -y2 / 2}));
        }

        private void box(Texture t, double x1, double x2, double z1, double z2, double y1, double y2) {
            side(t, x1, z1, z2, y1, y2);
            side(t, x2, z1, z2, y1, y2);
            across(t, z1, x1, x2, y1, y2);
            across(t, z2, x1, x2, y1, y2);
            flat(t, x1, x2, z1, z2, y2);
        }

        private static Texture darkStone() {
            BufferedImage im = Textures.noisy(128, 0x35383B, 9);
            Graphics2D g = im.createGraphics();
            Random r = new Random(11);
            for (int i = 0; i < 60; i++) {
                g.setColor(new Color(r.nextBoolean() ? 0x4A4F52 : 0x25272A));
                int x = r.nextInt(128), y = r.nextInt(128);
                g.drawLine(x, y, x + r.nextInt(25) - 12, y + r.nextInt(9) - 4);
            }
            g.dispose();
            return new Texture(im);
        }

        /** Daylight view through a window: pale sky, trees, and a grey metal frame. */
        private static Texture windowView() {
            BufferedImage im = Textures.blank(256, 256);
            Graphics2D g = im.createGraphics();
            g.setPaint(new GradientPaint(0, 0, new Color(0xD6EAF6), 0, 170, new Color(0xF4F8F4)));
            g.fillRect(0, 0, 256, 256);
            Random r = new Random(5);
            int[] greens = {0x7FA35C, 0x5F8A45, 0x9CBB72, 0x4E7A3C};
            for (int i = 0; i < 420; i++) {
                int x = r.nextInt(280) - 12, y = 135 + r.nextInt(130) + (int) (18 * Math.sin(x * 0.045));
                int d = 10 + r.nextInt(22);
                g.setColor(new Color(greens[r.nextInt(greens.length)]));
                g.fillOval(x - d / 2, y - d / 2, d, d);
            }
            g.setColor(new Color(0x74777B));
            g.fillRect(0, 0, 256, 9);
            g.fillRect(0, 247, 256, 9);
            for (int x : new int[]{0, 81, 167, 247}) g.fillRect(x, 0, 9, 256);
            g.fillRect(0, 62, 256, 6);
            g.dispose();
            return new Texture(im);
        }
    }

    // =====================================================================
    //  Software renderer: sky, ground, shadows, textured polygons, fog
    // =====================================================================
    static class Renderer {
        static final double NEAR = 0.2, GRID = 0.4, HALF = 76;
        static final int N = (int) (HALF * 2 / GRID);

        final Scene scene = new Scene();
        final Hall hall = new Hall();
        private boolean indoor; // true while drawing the auditorium: steady light, no fog
        private final float[] shade = new float[N * N];
        private final float[] glow = new float[N * N];
        private final byte[] ground = new byte[N * N];
        private final float[] noise = new float[256 * 256];
        private double hour = -1;
        double sunX, sunY, sunZ, day, dusk, night;
        private int horizonColor, zenithColor, ambR, ambG, ambB, sunR, sunG, sunB;

        Renderer() {
            Random r = new Random(3);
            for (int octave = 4; octave <= 64; octave *= 2) {
                float[] lattice = new float[octave * octave];
                for (int i = 0; i < lattice.length; i++) lattice[i] = r.nextFloat();
                for (int y = 0; y < 256; y++)
                    for (int x = 0; x < 256; x++) {
                        double fx = x * octave / 256.0, fy = y * octave / 256.0;
                        int ix = (int) fx, iy = (int) fy;
                        double tx = fx - ix, ty = fy - iy;
                        tx = tx * tx * (3 - 2 * tx);
                        ty = ty * ty * (3 - 2 * ty);
                        int jx = (ix + 1) % octave, jy = (iy + 1) % octave;
                        double top = lattice[iy * octave + ix] * (1 - tx) + lattice[iy * octave + jx] * tx;
                        double bot = lattice[jy * octave + ix] * (1 - tx) + lattice[jy * octave + jx] * tx;
                        noise[y * 256 + x] += (float) ((top * (1 - ty) + bot * ty) * 2.06 / octave * 2);
                    }
            }
            for (int j = 0; j < N; j++)
                for (int i = 0; i < N; i++) {
                    double x = i * GRID - HALF, z = j * GRID - HALF;
                    ground[j * N + i] = material(x, z);
                    double sum = 0;
                    for (double[] l : scene.lamps) {
                        double d2 = (x - l[0]) * (x - l[0]) + (z - l[1]) * (z - l[1]);
                        if (d2 < 64) sum += Math.pow(1 - d2 / 64, 2);
                    }
                    glow[j * N + i] = (float) Math.min(1, sum);
                }
            setHour(11);
        }

        static final double RIVER_HALF_WIDTH = 7.0;      // half-width of the bypass road (was the river)
        static final double BYPASS_X = 82.0;             // the bypass road runs north-south behind the east wall

        /** Middle of the river that winds from north to south behind the back wall. */
        static double riverCentreX(double z) {
            return 82.0 + 2.2 * Math.sin(z * 0.055) + 0.8 * Math.sin(z * 0.16);
        }

        /** Natural meandering shoreline of Chembarambakkam Lake east of campus. */
        static double lakeShoreX(double z) {
            return 132.0 + 5.5 * Math.sin(z * 0.045) + 2.8 * Math.cos(z * 0.11);
        }

        /** The paved walkway from the road to the hostel, and the forecourt in front of it. */
        static boolean hostelPath(double x, double z) {
            return onPath(x, z, PATH_HALF);
        }

        /** 0 grass, 1 road, 2 paving, 3 road marking, 4 water, 5 red earth. */
        static byte material(double x, double z) {
            if (x <= -73.0 && x >= -93.0) {
                return (byte) ((x > -84.2 && x < -81.8 && Math.abs(z) >= 4.5) ? 5 : 1);
            }
            if (x <= -60.0 && x > -73.0) {
                if (Math.abs(z) < 4.5) return 1;
                if (Math.abs(z) < 6.8) return 2;
            }
            if (hostelPath(x, z)) return 2;
            boolean ns = Math.abs(x) < 4 && z > 0 && z < 41, ew = Math.abs(z) < 4 && x > -56 && x < 44;
            if (ns && Math.abs(x) < 0.2 && Math.floorMod((int) Math.floor(z / 2), 2) == 0) return 3;
            if (ew && Math.abs(z) < 0.2 && Math.floorMod((int) Math.floor(x / 2), 2) == 0) return 3;
            if (ns || ew) return 1;
            if ((Math.abs(x) < 5.6 && z > 0 && z < 42) || (Math.abs(z) < 5.6 && x > -56 && x < 45)) return 2;
            if (x >= -56 && x <= -40 && z >= -52 && z <= -34) return 2; // west bus bay apron
            for (Building b : BUILDINGS) {
                if (b.distanceTo(x, z) < 2.2) return 2;
                if (Math.abs(x - b.x) < 2.6 && b.x != 0 && !b.name.endsWith("LAB") && z * b.z > 0 && Math.abs(z) < Math.abs(b.z)) return 2;
            }
            return 0;
        }

        void setHour(double h) {
            if (h == hour) return;
            hour = h;
            double a = Math.PI * (h - 6) / 12.5, el = Math.sin(a);
            day = clamp01(el * 3 + 0.15);
            night = 1 - day;
            dusk = clamp01(1 - Math.abs(el - 0.12) / 0.35);
            double x = Math.cos(a) * 0.9, y = el > -0.05 ? Math.max(0.12, el) : 0.7, z = -0.55;
            if (el <= -0.05) x = 0.4;
            double len = Math.sqrt(x * x + y * y + z * z);
            sunX = x / len; sunY = y / len; sunZ = z / len;
            horizonColor = mix(mix(0x1A2440, 0xC3DAEC, day), 0xF29A62, dusk * 0.85);
            zenithColor = mix(mix(0x050918, 0x3F7FD0, day), 0x52619C, dusk * 0.6);
            ambR = (int) (62 + 78 * day);
            ambG = (int) (72 + 76 * day - 8 * dusk);
            ambB = (int) (108 + 60 * day - 25 * dusk);
            sunR = (int) (25 + 140 * day + 35 * dusk);
            sunG = (int) (30 + 125 * day - 15 * dusk);
            sunB = (int) (55 + 80 * day - 45 * dusk);

            IntStream.range(0, N).parallel().forEach(j -> {
                for (int i = 0; i < N; i++)
                    shade[j * N + i] = shadowed(i * GRID - HALF, j * GRID - HALF) ? 0f : 1f;
            });
        }

        private boolean shadowed(double px, double pz) {
            for (Building b : BUILDINGS) {
                if (b.hangout) continue;
                double[] o = {px, 0.01, pz}, d = {sunX, sunY, sunZ};
                double[] lo = {b.x - b.w / 2, 0, b.z - b.d / 2}, hi = {b.x + b.w / 2, b.h + 1, b.z + b.d / 2};
                double t0 = 0, t1 = 1e9;
                for (int k = 0; k < 3; k++) {
                    double inv = 1 / (Math.abs(d[k]) < 1e-9 ? 1e-9 : d[k]);
                    double a = (lo[k] - o[k]) * inv, c = (hi[k] - o[k]) * inv;
                    t0 = Math.max(t0, Math.min(a, c));
                    t1 = Math.min(t1, Math.max(a, c));
                }
                if (t0 < t1) return true;
            }
            for (double[] t : scene.trees) {
                double ox = t[0] - px, oy = t[2] * 0.64, oz = t[1] - pz;
                double along = ox * sunX + oy * sunY + oz * sunZ;
                double miss = ox * ox + oy * oy + oz * oz - along * along, r = t[2] * 0.34;
                if (along > 0 && miss < r * r) return true;
            }
            return false;
        }

        private double sample(float[] map, double x, double z) {
            double fx = (x + HALF) / GRID, fz = (z + HALF) / GRID;
            int i = (int) fx, j = (int) fz;
            if (fx < 0 || fz < 0 || i >= N - 1 || j >= N - 1) return map == shade ? 1 : 0;
            double tx = fx - i, tz = fz - j;
            int k = j * N + i;
            return (map[k] * (1 - tx) + map[k + 1] * tx) * (1 - tz) + (map[k + N] * (1 - tx) + map[k + N + 1] * tx) * tz;
        }

        private static class Tri {
            double[] x = new double[3], y = new double[3], iz = new double[3], u = new double[3], v = new double[3];
            Texture tex;
            double density;
            int r, g, b, seed;
            boolean glow;
        }

        void render(int[] px, float[] depth, int w, int h, double ex, double ey, double ez,
                    double yaw, double pitch, double time) {
            double focal = Math.max(w * 0.72, h * 0.85), hor = h / 2.0 + pitch * focal;
            double cos = Math.cos(yaw), sin = Math.sin(yaw);

            List<Tri> tris = new ArrayList<>();
            int id = 0;
            for (Face f : scene.faces) {
                id++;
                double facing = (ex - f.v[0][0]) * f.nx + (ey - f.v[0][1]) * f.ny + (ez - f.v[0][2]) * f.nz;
                double flip = facing < 0 ? -1 : 1;
                if (f.ny * flip < -0.5) flip = -flip;
                double diffuse = Math.max(0, flip * (f.nx * sunX + f.ny * sunY + f.nz * sunZ));
                project(tris, f.v, f.tex, f.texelsPerMetre,
                        (int) (ambR + sunR * diffuse), (int) (ambG + sunG * diffuse), (int) (ambB + sunB * diffuse),
                        f.glow, id, ex, ey, ez, cos, sin, focal, w, hor);
            }

            // Animated NH-48 highway vehicles (yellow RIT buses & cars) outside the main gate
            projectHighwayTraffic(tris, time, ex, ey, ez, cos, sin, focal, w, hor);

            for (double[] t : scene.trees)
                sprite(tris, isPalm(t) ? scene.palm : (t[0] > t[1]) ? scene.treeA : scene.treeB, t[0], 0, t[1], t[2], t[2],
                        ex, ey, ez, cos, sin, focal, w, hor);
            for (Walker p : scene.walkers) {
                boolean step = !p.talking && ((int) (p.clock * 3) & 1) == 1;
                sprite(tris, step ? p.b : p.a, p.x, p.floorY, p.z, 0.95, 1.85,
                        ex, ey, ez, cos, sin, focal, w, hor);
            }

            // Render resting and flying birds; pose switching gives a simple wing-flap effect.
            for (Bird b : scene.birds) {
                if (b.gone) continue;
                Texture bTex = b.getTexture(scene);
                if (b.flying) {
                    if (b.type == 0) bTex = Math.sin(b.wingPhase) > 0 ? scene.pigeonPeck : scene.pigeonRest;
                    else if (b.type == 1) bTex = Math.sin(b.wingPhase) > 0 ? scene.sparrowPeck : scene.sparrowRest;
                    else bTex = Math.sin(b.wingPhase) > 0 ? scene.dovePeck : scene.doveRest;
                }
                sprite(tris, bTex, b.x, b.y, b.z, 0.44 * b.scale, 0.34 * b.scale,
                        ex, ey, ez, cos, sin, focal, w, hor);
            }

            for (int i = 0; i < 0; i++) {
                double t = (time * 0.8 + i * 0.137) % 1, a = i * 2.39996;
                double reach = t * (1.2 + (i % 3) * 0.5);
                double y = 2.35 + 4.2 * t * (1 - t) * (0.7 + (i % 5) * 0.12) - t * t * 1.7;
                sprite(tris, scene.drop, Math.cos(a) * reach, y, Math.sin(a) * reach, 0.09, 0.14,
                        ex, ey, ez, cos, sin, focal, w, hor);
            }

            int bands = Math.max(1, Runtime.getRuntime().availableProcessors() * 2);
            IntStream.range(0, bands).parallel().forEach(band -> {
                int from = h * band / bands, to = h * (band + 1) / bands;
                background(px, depth, w, from, to, ex, ey, ez, cos, sin, focal, hor, time);
                for (Tri t : tris) raster(px, depth, w, from, to, t, focal);
            });
        }

        /** Draws the auditorium interior in place of the outdoor campus. */
        void renderHall(int[] px, float[] depth, int w, int h, double ex, double ey, double ez,
                        double yaw, double pitch) {
            double focal = Math.max(w * 0.72, h * 0.85), hor = h / 2.0 + pitch * focal;
            double cos = Math.cos(yaw), sin = Math.sin(yaw);
            List<Tri> tris = new ArrayList<>();
            int daylight = (int) (50 + 215 * day);
            for (Face f : hall.faces) {
                double facing = (ex - f.v[0][0]) * f.nx + (ey - f.v[0][1]) * f.ny + (ez - f.v[0][2]) * f.nz;
                double flip = facing < 0 ? -1 : 1;
                double nx = f.nx * flip, ny = Math.abs(f.ny), nz = f.nz * flip;
                // soft ceiling light, plus daylight coming in from the windows on the right (+x)
                int shade = (int) (208 + 46 * ny + 30 * Math.max(0, nx) * day
                        - 14 * Math.max(0, -nx) - 8 * Math.max(0, -nz));
                // gentle falloff towards the left wall, away from the windows
                shade += (int) (f.v[0][0] * 1.8 * day);
                if (f.glow) shade = daylight;
                project(tris, f.v, f.tex, f.texelsPerMetre, shade, shade, shade - 3, false, 0,
                        ex, ey, ez, cos, sin, focal, w, hor);
            }
            indoor = true;
            int bands = Math.max(1, Runtime.getRuntime().availableProcessors() * 2);
            IntStream.range(0, bands).parallel().forEach(band -> {
                int from = h * band / bands, to = h * (band + 1) / bands;
                Arrays.fill(px, from * w, to * w, 0x2A2824);
                Arrays.fill(depth, from * w, to * w, 0f);
                for (Tri t : tris) raster(px, depth, w, from, to, t, focal);
            });
            indoor = false;
        }

        private void projectHighwayTraffic(List<Tri> tris, double time, double ex, double ey, double ez,
                                           double cos, double sin, double focal, int w, double hor) {
            // Southbound & northbound vehicles along NH-48 outside the Main Gate
            double[][] vehicles = {
                {-77.5, -1, 13.0, 0, 1},  // RIT College Bus heading south
                {-77.5, -1, 13.0, 85, 0}, // Highway car
                {-88.5, 1, 15.0, 35, 1},  // RIT College Bus heading north
                {-88.5, 1, 15.0, 110, 0}  // Highway car
            };
            for (double[] v : vehicles) {
                double laneX = v[0], dir = v[1], speed = v[2], offset = v[3];
                boolean isBus = v[4] > 0.5;
                double span = 180.0;
                double zPos = ((time * speed + offset) % span) - span / 2.0;
                zPos *= dir;
                double bw = isBus ? 2.4 : 1.9;
                double bl = isBus ? 7.6 : 4.2;
                double bh = isBus ? 2.75 : 1.45;
                double y0 = 0.25, y1 = y0 + bh;
                double x1 = laneX - bw / 2, x2 = laneX + bw / 2, z1 = zPos - bl / 2, z2 = zPos + bl / 2;
                Texture side = isBus ? scene.busSide : scene.highwayCar;
                Texture front = isBus ? scene.busFront : scene.highwayCar;
                Texture top = isBus ? scene.busRoof : scene.highwayCar;
                int dr = (int) (ambR + sunR * 0.7), dg = (int) (ambG + sunG * 0.7), db = (int) (ambB + sunB * 0.7);
                int tr = (int) (ambR + sunR * Math.max(0.2, sunY)), tg = (int) (ambG + sunG * Math.max(0.2, sunY)),
                        tb = (int) (ambB + sunB * Math.max(0.2, sunY));
                project(tris, new double[][]{{x2, y0, z1, 0, 0.999}, {x2, y0, z2, 0.999, 0.999}, {x2, y1, z2, 0.999, 0}, {x2, y1, z1, 0, 0}},
                        side, 16, dr, dg, db, false, 99, ex, ey, ez, cos, sin, focal, w, hor);
                project(tris, new double[][]{{x1, y0, z2, 0, 0.999}, {x1, y0, z1, 0.999, 0.999}, {x1, y1, z1, 0.999, 0}, {x1, y1, z2, 0, 0}},
                        side, 16, dr, dg, db, false, 99, ex, ey, ez, cos, sin, focal, w, hor);
                project(tris, new double[][]{{x1, y0, z1, 0, 0.999}, {x2, y0, z1, 0.999, 0.999}, {x2, y1, z1, 0.999, 0}, {x1, y1, z1, 0, 0}},
                        front, 16, dr, dg, db, false, 99, ex, ey, ez, cos, sin, focal, w, hor);
                project(tris, new double[][]{{x2, y0, z2, 0, 0.999}, {x1, y0, z2, 0.999, 0.999}, {x1, y1, z2, 0.999, 0}, {x2, y1, z2, 0, 0}},
                        front, 16, dr, dg, db, false, 99, ex, ey, ez, cos, sin, focal, w, hor);
                project(tris, new double[][]{{x1, y1, z1, 0, 0}, {x1, y1, z2, 0, 0.999}, {x2, y1, z2, 0.999, 0.999}, {x2, y1, z1, 0.999, 0}},
                        top, 16, tr, tg, tb, false, 99, ex, ey, ez, cos, sin, focal, w, hor);
            }
        }

        private void sprite(List<Tri> out, Texture t, double x, double y, double z, double width, double height,
                            double ex, double ey, double ez, double cos, double sin, double focal, int w, double hor) {
            double rx = cos * width / 2, rz = -sin * width / 2;
            double[][] v = {{x - rx, y, z - rz, 0, 0.999}, {x + rx, y, z + rz, 0.999, 0.999},
                    {x + rx, y + height, z + rz, 0.999, 0}, {x - rx, y + height, z - rz, 0, 0}};
            double light = 0.75;
            project(out, v, t, t.w[0] / width, (int) (ambR + sunR * light), (int) (ambG + sunG * light),
                    (int) (ambB + sunB * light), false, 0, ex, ey, ez, cos, sin, focal, w, hor);
        }

        private void project(List<Tri> out, double[][] v, Texture tex, double density, int r, int g, int b,
                             boolean isGlow, int seed, double ex, double ey, double ez,
                             double cos, double sin, double focal, int w, double hor) {
            int n = v.length, m = 0;
            double[][] cam = new double[n][];
            for (int i = 0; i < n; i++) {
                double dx = v[i][0] - ex, dz = v[i][2] - ez;
                cam[i] = new double[]{dx * cos - dz * sin, v[i][1] - ey, dx * sin + dz * cos, v[i][3], v[i][4]};
            }
            double[][] clip = new double[n * 2][];
            for (int i = 0; i < n; i++) {
                double[] a = cam[i], c = cam[(i + 1) % n];
                if (a[2] >= NEAR) clip[m++] = a;
                if ((a[2] >= NEAR) != (c[2] >= NEAR)) {
                    double t = (NEAR - a[2]) / (c[2] - a[2]);
                    double[] p = new double[5];
                    for (int k = 0; k < 5; k++) p[k] = a[k] + t * (c[k] - a[k]);
                    clip[m++] = p;
                }
            }
            for (int i = 1; i + 1 < m; i++) {
                Tri t = new Tri();
                double[][] p = {clip[0], clip[i], clip[i + 1]};
                for (int k = 0; k < 3; k++) {
                    double iz = 1 / p[k][2];
                    t.x[k] = w / 2.0 + p[k][0] * iz * focal;
                    t.y[k] = hor - p[k][1] * iz * focal;
                    t.iz[k] = iz;
                    t.u[k] = p[k][3] * iz;
                    t.v[k] = p[k][4] * iz;
                }
                t.tex = tex; t.density = density; t.r = r; t.g = g; t.b = b; t.glow = isGlow; t.seed = seed;
                out.add(t);
            }
        }

        private void raster(int[] px, float[] depth, int w, int from, int to, Tri t, double focal) {
            double[] x = t.x, y = t.y;
            double area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
            if (Math.abs(area) < 1e-6) return;
            int top = Math.max(from, (int) Math.ceil(Math.min(y[0], Math.min(y[1], y[2])) - 0.5));
            int bottom = Math.min(to - 1, (int) Math.floor(Math.max(y[0], Math.max(y[1], y[2])) - 0.5));
            for (int row = top; row <= bottom; row++) {
                double yc = row + 0.5, left = 1e18, right = -1e18;
                for (int e = 0; e < 3; e++) {
                    int a = e, b = (e + 1) % 3;
                    if ((y[a] <= yc) != (y[b] <= yc)) {
                        double xc = x[a] + (yc - y[a]) * (x[b] - x[a]) / (y[b] - y[a]);
                        left = Math.min(left, xc);
                        right = Math.max(right, xc);
                    }
                }
                int c0 = Math.max(0, (int) Math.ceil(left - 0.5));
                int c1 = Math.min(w - 1, (int) Math.ceil(right - 0.5) - 1);
                for (int col = c0; col <= c1; col++) {
                    double xc = col + 0.5;
                    double b1 = ((xc - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (yc - y[0])) / area;
                    double b2 = ((x[1] - x[0]) * (yc - y[0]) - (xc - x[0]) * (y[1] - y[0])) / area;
                    double b0 = 1 - b1 - b2;
                    double iz = b0 * t.iz[0] + b1 * t.iz[1] + b2 * t.iz[2];
                    int k = row * w + col;
                    if (iz <= depth[k]) continue;
                    double z = 1 / iz;
                    double u = (b0 * t.u[0] + b1 * t.u[1] + b2 * t.u[2]) * z;
                    double v = (b0 * t.v[0] + b1 * t.v[1] + b2 * t.v[2]) * z;
                    int ratio = (int) (z / focal * t.density);
                    int level = ratio < 2 ? 0 : Math.min(t.tex.px.length - 1, 31 - Integer.numberOfLeadingZeros(ratio));
                    int tw = t.tex.w[level], th = t.tex.h[level];
                    int tx = (int) ((u + 1024) * tw) & (tw - 1), ty = (int) ((v + 1024) * th) & (th - 1);
                    int c = t.tex.px[level][ty * tw + tx];
                    if ((c >>> 24) < 128) continue;
                    int colour = lit(c, t.r, t.g, t.b);
                    if (!indoor && night > 0.3) {
                        if (t.glow) colour = mix(colour, 0xFFE9A8, night);
                        else if ((c >>> 24) == 254) {
                            int cell = ((int) Math.floor(u) * 73856093) ^ ((int) Math.floor(v) * 19349663)
                                    ^ (t.seed * 83492791);
                            if (Math.floorMod(cell, 100) < 55) colour = mix(colour, mix(0xFFC873, c & 0xFFFFFF, 0.25), night);
                        }
                    }
                    depth[k] = (float) iz;
                    px[k] = indoor ? colour : fog(colour, z);
                }
            }
        }

        /** Coconut palms line the boundary, highway approach, and Chembarambakkam lakeside. */
        private static boolean isPalm(double[] t) {
            return Math.abs(t[0]) >= 60 || Math.abs(t[1]) >= 60 || (Math.abs(t[1]) == 7.5 && t[0] < 0);
        }

        private int fog(int c, double z) {
            if (z < 28) return c;
            return mix(c, horizonColor, Math.min(0.85, (z - 28) / 210));
        }

        private void background(int[] px, float[] depth, int w, int from, int to, double ex, double ey, double ez,
                                double cos, double sin, double focal, double hor, double time) {
            Texture[] surface = {scene.grass, scene.road, scene.paving, scene.line, scene.water, scene.redEarth};
            for (int row = from; row < to; row++) {
                double down = (row + 0.5 - hor) / focal;
                for (int col = 0; col < w; col++) {
                    double side = (col + 0.5 - w / 2.0) / focal;
                    double dx = side * cos + sin, dz = -side * sin + cos;
                    int k = row * w + col;
                    if (down > 0.0005) {
                        double z = ey / down;
                        double gx = ex + dx * z, gz = ez + dz * z;
                        int i = (int) ((gx + HALF) / GRID + 0.5), j = (int) ((gz + HALF) / GRID + 0.5);
                        int m = (i >= 0 && j >= 0 && i < N && j < N) ? ground[j * N + i] : 0;

                        // Outer surroundings around RIT Kuthambakkam:
                        double shoreX = lakeShoreX(gz);
                        if (gx <= -73.0 && gx >= -93.0) {
                            // 4-lane divided Chennai-Bengaluru Highway (NH-48)
                            if (Math.abs(gz) < 2.8 && Math.floorMod((int) Math.floor(gz * 1.4), 2) == 0 && gx < -74.0 && gx > -92.0) {
                                m = 3; // pedestrian zebra crossing outside RIT Main Gate
                            } else if (gx > -84.2 && gx < -81.8 && Math.abs(gz) >= 4.5) {
                                m = 5; // red-earth / planted central median
                            } else if ((Math.abs(gx + 77.4) < 0.16 || Math.abs(gx + 88.6) < 0.16)
                                    && Math.floorMod((int) Math.floor(gz / 3.5), 2) == 0) {
                                m = 3; // dashed lane markings
                            } else if (Math.abs(gx + 73.2) < 0.18 || Math.abs(gx + 92.8) < 0.18) {
                                m = 3; // highway shoulder edge lines
                            } else {
                                m = 1; // asphalt carriageway
                            }
                        } else if ((gx <= -60.0 && gx > -73.0) && Math.abs(gz) < 4.5) {
                            m = 1; // entrance drive from NH-48 into Main Gate
                        } else if ((gx <= -60.0 && gx > -73.0) && Math.abs(gz) < 6.8) {
                            m = 2; // paved pedestrian apron flanking the front gate
                        } else if ((gx < -71.5 && gx > -73.0) || (gx < -93.0 && gx > -95.5)) {
                            m = 5; // characteristic red-earth highway shoulders
                        } else if (Math.abs(gx) > 76 || Math.abs(gz) > 76) {
                            // Mix natural grass with subtle red-earth paths/patches outside compound
                            float patch = noise[((int) (gz * 0.45 + 2048) & 255) * 256 + ((int) (gx * 0.45 + 2048) & 255)];
                            if (patch > 1.24) m = 5;
                        }

                        Texture t = surface[m];
                        int ratio = (int) (z / focal * 32);
                        int level = ratio < 2 ? 0 : Math.min(t.px.length - 1, 31 - Integer.numberOfLeadingZeros(ratio));
                        int tw = t.w[level];
                        int c = t.px[level][((int) ((gz / 4 + 1024) * tw) & (tw - 1)) * tw
                                + ((int) ((gx / 4 + 1024) * tw) & (tw - 1))];
                        if (m == 0) {
                            float patch = noise[((int) (gz * 3 + 2048) & 255) * 256 + ((int) (gx * 3 + 2048) & 255)];
                            c = lit(c, (int) (215 + patch * 45), (int) (225 + patch * 32), 240);
                        } else if (m == 4) {
                            // Animated ripples & sky/sun shimmer on Chembarambakkam Lake
                            double across = Math.abs(gx - riverCentreX(gz));
                            boolean river = across < RIVER_HALF_WIDTH;
                            double ripple = river             // river ripples travel downstream
                                    ? Math.sin(gz * 1.3 + time * 4.5 + gx * 0.5) * Math.cos(gz * 0.45 + time * 2.0 - gx * 1.1)
                                    : Math.sin(gx * 0.8 + gz * 0.55 + time * 2.4)
                                            * Math.cos(gx * 0.35 - gz * 0.7 + time * 1.7);
                            c = mix(c, horizonColor, (river ? 0.22 : 0.38) + 0.14 * ripple);
                            if (river && across > RIVER_HALF_WIDTH - 0.7 && ripple > 0.15)
                                c = mix(c, 0xE8F6FF, 0.55);   // foam along the banks
                            double glint = Math.max(0, ripple) * (0.22 + 0.35 * day + 0.3 * dusk);
                            if (glint > 0.42) c = mix(c, night > 0.6 ? 0xC8DCFF : 0xFFF3D4, (glint - 0.42) * 1.4);
                        }

                        double sun = sample(shade, gx, gz) * Math.max(0.15, sunY) * 1.15;
                        double lamp = sample(glow, gx, gz) * night;
                        // NH-48 highway lamp glow at night
                        if (night > 0.25 && gx < -72 && gx > -94) {
                            double hz = Math.floorMod((int) Math.round(gz), 18);
                            if (hz > 9) hz -= 18;
                            double d2 = (gx + 83) * (gx + 83) + hz * hz;
                            if (d2 < 81) lamp = Math.max(lamp, Math.pow(1 - d2 / 81, 1.8) * night);
                        }
                        int colour = lit(c, (int) (ambR + sunR * sun + 260 * lamp),
                                (int) (ambG + sunG * sun + 200 * lamp), (int) (ambB + sunB * sun + 90 * lamp));
                        px[k] = fog(colour, z);
                        depth[k] = (float) (1 / z) * 0.995f;
                    } else {
                        px[k] = sky(dx, -down, dz, time);
                        depth[k] = 0;
                    }
                }
            }
        }

        private int sky(double dx, double dy, double dz, double time) {
            double flat = Math.sqrt(dx * dx + dz * dz), up = Math.max(0, dy) / flat;
            int c = mix(horizonColor, zenithColor, Math.sqrt(clamp01(up * 1.3)));
            double len = Math.sqrt(dx * dx + dy * dy + dz * dz);
            double towards = (dx * sunX + dy * sunY + dz * sunZ) / len;
            if (towards > 0.9) {
                double halo = Math.pow(clamp01((towards - 0.9) * 10), 6);
                c = mix(c, night > 0.7 ? 0x9FB0D0 : 0xFFF0C8, halo * 0.7);
                if (towards > 0.9993) c = night > 0.7 ? 0xE8EEFF : 0xFFFBEA;
            }
            if (night > 0.6 && up > 0.08) {
                int sx = (int) (Math.atan2(dx, dz) * 260), sy = (int) (up * 260);
                int hash = sx * 374761393 + sy * 668265263;
                hash = (hash ^ (hash >>> 13)) * 1274126177;
                hash ^= hash >>> 16;
                if (Math.floorMod(hash, 460) == 0) c = mix(c, 0xFFFFFF, (night - 0.6) * 2);
            }
            if (up > 0.02) {
                double cu = dx / (dy + 0.12 * flat), cv = dz / (dy + 0.12 * flat);
                float n = noise[((int) (cv * 42 + 4096) & 255) * 256 + ((int) (cu * 42 + time * 2 + 4096) & 255)];
                double cover = clamp01((n - 1.02) * 1.85) * clamp01(up * 5.5);
                int cloud = mix(mix(0x28304A, 0xFFFFFF, day), 0xFFC09A, dusk * 0.7);
                c = mix(c, cloud, cover * 0.9);
            }

            double angle = Math.atan2(dx, dz);

            // Distant soaring flock silhouettes in daytime tropical sky
            if (day > 0.45 && up > 0.08 && up < 0.24) {
                double bAngle = angle - time * 0.015;
                double bSlot = bAngle * 22;
                double bCell = Math.floor(bSlot);
                if (Math.sin(bCell * 19.7) > 0.88) {
                    double bx = (bSlot - bCell - 0.5) / 22;
                    double by = up - (0.13 + 0.04 * Math.sin(bCell * 7.1));
                    double flap = Math.sin(time * 6.0 + bCell) * 0.002;
                    if (Math.abs(bx) < 0.012 && Math.abs(by - Math.abs(bx) * 0.4 - flap) < 0.0014) {
                        c = mix(c, 0x2A3242, day * 0.65);
                    }
                }
            }

            // Layer 1 (far): Hazy Kuthambakkam / Sriperumbudur distant skyline, water towers & Chembarambakkam bund
            double farRidge = 0.036 + 0.011 * Math.sin(angle * 7 + 1.1) + 0.006 * Math.sin(angle * 19)
                    + 0.003 * Math.sin(angle * 47);
            // Flatten the eastern horizon slightly over Chembarambakkam Lake
            if (dx > 0.35) farRidge *= 0.68;
            int farHaze = mix(mix(0x0D1526, 0x628A6D, day), horizonColor, 0.58);
            if (up < farRidge) c = farHaze;

            // Layer 2 (mid): Dense tropical canopy (neem, tamarind, banyan) & distant EVP/suburban silhouettes
            double midRidge = 0.022 + 0.008 * Math.sin(angle * 11) + 0.006 * Math.sin(angle * 29 + 2)
                    + 0.003 * Math.sin(angle * 73);
            if (dx > 0.35) midRidge *= 0.6;
            int midTree = mix(mix(0x09111E, 0x39633F, day), horizonColor, 0.35);
            if (up < midRidge) c = midTree;

            // Layer 3: Iconic Tamil Nadu coconut palm silhouettes ringing the campus horizon
            double slot = angle * 16, cell = Math.floor(slot);
            double dx0 = (slot - cell - 0.5) / 16, top = 0.052 + 0.026 * Math.abs(Math.sin(cell * 12.9));
            if (Math.sin(cell * 7.3) > 0.05 && up < top + 0.025) {
                double bend = Math.sin(cell * 3.1) * 0.003 * (up / top);
                boolean trunk = Math.abs(dx0 - bend) < 0.0017 && up < top;
                double tipX = dx0 - bend;
                double arch = top + 0.013 - Math.abs(tipX) * 0.75 - tipX * tipX * 14.0;
                boolean leaves = Math.abs(tipX) < 0.026 && up < arch && up > arch - 0.011 + Math.abs(tipX) * 0.15;
                if (trunk || leaves) c = midTree;
            }
            return c;
        }
    }

    // =====================================================================
    //  Background sound (differentiates grass vs paving/road footsteps)
    // =====================================================================
    static class Ambience {
        static final int RATE = 22050;
        volatile boolean on = true;
        volatile double day = 1;
        volatile double fountain = 0;
        volatile boolean indoors = false;
        volatile int steps = 0;
        volatile int stepMaterial = 0; // 0 = grass, 1 = road, 2 = paving, 3 = line, 4 = water, 5 = redEarth

        private final Random r = new Random();
        private double wind, murmurLow, murmurHigh, water, thud, chirpPhase;
        private double grassRustle, grassSwish, stoneTap;
        private int chirpLeft, chirpLength, chirpsToGo, stepsPlayed, stepLeft, stepLength;
        private int currentStepMat = 0;
        private double chirpPitch;
        private long n;

        void start() {
            Thread t = new Thread(this::play, "campus-sound");
            t.setDaemon(true);
            t.start();
        }

        private void play() {
            AudioFormat format = new AudioFormat(RATE, 16, 1, true, false);
            try (SourceDataLine line = AudioSystem.getSourceDataLine(format)) {
                line.open(format, 8192);
                line.start();
                byte[] buffer = new byte[2048];
                while (true) {
                    fill(buffer);
                    line.write(buffer, 0, buffer.length);
                }
            } catch (Exception e) {
                System.err.println("Background sound is not available: " + e.getMessage());
            }
        }

        void fill(byte[] out) {
            for (int i = 0; i < out.length; i += 2, n++) {
                double t = (double) n / RATE, noise = r.nextDouble() * 2 - 1;
                wind += (noise - wind) * 0.02;
                double v = wind * (0.12 + 0.05 * Math.sin(t * 0.7));
                murmurLow += (noise - murmurLow) * 0.12;
                murmurHigh += (murmurLow - murmurHigh) * 0.03;
                double talk = Math.max(0, Math.sin(t * 11) * Math.sin(t * 3.1) + 0.5);
                v += (murmurLow - murmurHigh) * talk * 0.05 * day;
                water += (noise - water) * 0.45;
                v += (noise - water) * 0.09 * fountain;

                if (chirpLeft == 0) {
                    if (chirpsToGo == 0 && r.nextInt(RATE * 3) == 0) {
                        chirpsToGo = 2 + r.nextInt(4);
                        chirpPitch = 2200 + r.nextInt(1800);
                    }
                    if (chirpsToGo > 0 && r.nextInt(RATE / 12) == 0) {
                        chirpsToGo--;
                        chirpLeft = chirpLength = RATE / 14 + r.nextInt(RATE / 20);
                    }
                } else {
                    double k = 1 - (double) chirpLeft-- / chirpLength;
                    chirpPhase += 2 * Math.PI * (chirpPitch + 900 * Math.sin(k * Math.PI * 1.5)) / RATE;
                    v += Math.sin(chirpPhase) * Math.sin(Math.PI * k) * 0.07 * day;
                }
                if (day < 0.5 && (t % 0.9) < 0.35 && Math.sin(2 * Math.PI * 28 * t) > 0)
                    v += Math.sin(2 * Math.PI * 4300 * t) * 0.035 * (1 - day);

                if (indoors) v *= 0.06; // walls shut out birds, wind and chatter

                // --- FOOTSTEPS: DIFFERENT SOUND FOR GRASS VS PAVING/ROAD ---
                if (stepsPlayed != steps) {
                    stepsPlayed = steps;
                    currentStepMat = stepMaterial;
                    stepLength = (currentStepMat == 0) ? (RATE / 7) : (RATE / 11);
                    stepLeft = stepLength;
                }
                if (stepLeft > 0) {
                    double fade = (double) stepLeft-- / stepLength;
                    if (currentStepMat == 0) {
                        grassRustle += (noise - grassRustle) * 0.45;
                        grassSwish += (grassRustle - grassSwish) * 0.28;
                        thud += (noise - thud) * 0.05;
                        double bladeCrush = (grassRustle - grassSwish) * 2.2;
                        double turfCushion = thud * 0.6;
                        v += (bladeCrush * 0.7 + turfCushion) * fade * 0.95;
                    } else {
                        stoneTap += (noise - stoneTap) * 0.18;
                        double click = (stepLength - stepLeft < RATE / 180) ? (noise * 0.9) : 0;
                        v += (stoneTap * fade * fade * 1.2 + click * fade * 0.8);
                    }
                }

                int sample = on ? (int) (Math.max(-1, Math.min(1, v)) * 30000) : 0;
                out[i] = (byte) sample;
                out[i + 1] = (byte) (sample >> 8);
            }
        }
    }

    // =====================================================================
    //  Voice over, using the speech engine built into the computer
    // =====================================================================
    static class Voice {
        volatile boolean on = true;
        private Process process;
        private final String os = System.getProperty("os.name").toLowerCase(Locale.ROOT);
        private int generation = 0;

        private static final String WINDOWS_SCRIPT = "Add-Type -AssemblyName System.Speech; "
                + "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
                + "while (($line = [Console]::In.ReadLine()) -ne $null) { "
                + "$p = $line.Split('|'); $s.SpeakAsyncCancelAll(); "
                + "if ($p.Length -ge 3) { try { $s.Rate = [int]$p[0]; "
                + "$b = New-Object System.Speech.Synthesis.PromptBuilder; "
                + "for ($i = 1; $i + 1 -lt $p.Length; $i += 2) { "
                + "$b.StartVoice([System.Speech.Synthesis.VoiceGender]$p[$i]); "
                + "$b.AppendText($p[$i + 1]); $b.EndVoice() }; "
                + "[void]$s.SpeakAsync($b) } catch {} } }";

        synchronized void start() {
            if (!os.startsWith("windows") || (process != null && process.isAlive())) return;
            try {
                process = new ProcessBuilder("powershell", "-NoProfile", "-NonInteractive", "-Command", WINDOWS_SCRIPT)
                        .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                        .redirectError(ProcessBuilder.Redirect.DISCARD).start();
            } catch (java.io.IOException e) {
                System.err.println("Voice is not available: " + e.getMessage());
            }
        }

        synchronized void say(String explorer, String person, boolean female, int speed) {
            if (!on) return;
            List<String> words = new ArrayList<>();
            List<Boolean> femaleVoice = new ArrayList<>();
            if (!explorer.trim().isEmpty()) {
                words.add(clean(explorer));
                femaleVoice.add(!female);
            }
            words.add(clean(person));
            femaleVoice.add(female);

            if (os.startsWith("windows")) {
                start();
                StringBuilder line = new StringBuilder().append(speed);
                for (int i = 0; i < words.size(); i++)
                    line.append('|').append(femaleVoice.get(i) ? "Female" : "Male").append('|').append(words.get(i));
                try { send(line.toString()); }
                catch (java.io.IOException e) { System.err.println("Voice is not available: " + e.getMessage()); }
                return;
            }
            stop();
            int mine = generation;
            Thread t = new Thread(() -> speakInTurn(words, femaleVoice, speed, mine), "campus-voice");
            t.setDaemon(true);
            t.start();
        }

        private static String clean(String text) {
            return text.replace(" - ", " to ").replace('|', ' ').replaceAll("\\s+", " ").trim();
        }

        private void speakInTurn(List<String> words, List<Boolean> femaleVoice, int speed, int mine) {
            try {
                for (int i = 0; i < words.size(); i++) {
                    Process current;
                    synchronized (this) {
                        if (mine != generation) return;
                        boolean female = femaleVoice.get(i);
                        ProcessBuilder command = os.startsWith("mac")
                                ? new ProcessBuilder("say", "-v", female ? "Samantha" : "Daniel",
                                        "-r", "" + (180 + speed * 12))
                                : new ProcessBuilder("espeak-ng", "-v", female ? "en+f3" : "en+m3",
                                        "-s", "" + (160 + speed * 12), "--stdin");
                        process = current = command.redirectOutput(ProcessBuilder.Redirect.DISCARD)
                                .redirectError(ProcessBuilder.Redirect.DISCARD).start();
                        send(words.get(i));
                        current.getOutputStream().close();
                    }
                    current.waitFor();
                }
            } catch (java.io.IOException e) {
                System.err.println("Voice is not available: " + e.getMessage());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }

        private void send(String line) throws java.io.IOException {
            if (process == null) return;
            process.getOutputStream().write((line + "\n").getBytes(java.nio.charset.StandardCharsets.US_ASCII));
            process.getOutputStream().flush();
        }

        synchronized void stop() {
            generation++;
            if (process == null || !process.isAlive()) return;
            if (os.startsWith("windows")) {
                try { send(""); } catch (java.io.IOException e) { process.destroy(); }
            } else process.destroy();
        }
    }

    // =====================================================================
    //  Interactive 3D view with Sit / Stand Support & Surface Footsteps
    // =====================================================================
    static class WorldView extends JPanel {
        static final double EYE = 1.9;
        static final double SIT_EYE_GROUND = 0.95;

        double camX = 0, camZ = -18, camY = EYE, yaw = 0, pitch = 0.05;
        boolean vrMode = false;
        boolean seated = false;
        boolean intro = true;                 // landing screen with a slowly turning campus behind it
        double feetY = 0;                     // floor height under the explorer (upper floors of the Green Building)
        double heightGoal = EYE;              // wheel raises this for a bird's-eye view
        java.util.function.IntConsumer onJump = i -> {};
        java.util.function.Consumer<Building> onPin = b -> {};
        private int introHover = -1;
        private final Rectangle[] introRows = new Rectangle[4];
        private final List<Object[]> pinRects = new ArrayList<>();
        boolean inside = false;          // inside the Wozniak Auditorium
        private boolean overview = false; // raised view of the whole hall, until you move
        Seat currentSeat = null;
        static final Building AUDITORIUM = BUILDINGS.stream()
                .filter(b -> b.name.equals("Wozniak Auditorium")).findFirst().orElse(null);

        Building nearby;
        boolean billOpen;
        String billNo = "";
        final List<String[]> billLines = new ArrayList<>();
        double billTotal, billTax, billSub;
        final Random billRng = new Random();
        Runnable onChange = () -> {};
        final Set<Integer> keys = new HashSet<>();
        final Renderer renderer = new Renderer();
        private BufferedImage frame;
        private float[] depth;
        private double velF, velS, bob, time;
        final Ambience ambience = new Ambience();
        final Voice voice = new Voice();
        private Walker speaker;
        private int mouseX, mouseY;
        private Building focus;
        private double[] flight;

        WorldView() {
            setPreferredSize(new Dimension(800, 600));
            setFocusable(true);
            addKeyListener(new KeyAdapter() {
                @Override public void keyPressed(KeyEvent e) {
                    if (intro) return;
                    if (e.getKeyCode() == KeyEvent.VK_C || e.getKeyCode() == KeyEvent.VK_SPACE) {
                        toggleSit();
                    } else if (e.getKeyCode() == KeyEvent.VK_B) {
                        if (nearKiosk()) generateBill();
                    } else if (e.getKeyCode() == KeyEvent.VK_ESCAPE) {
                        billOpen = false;
                    } else if (e.getKeyCode() == KeyEvent.VK_E) {
                        if (inside) leaveHall();
                        else if (atAuditorium()) enterHall();
                    } else {
                        keys.add(e.getKeyCode());
                    }
                }
                @Override public void keyReleased(KeyEvent e) { keys.remove(e.getKeyCode()); }
            });
            addFocusListener(new FocusAdapter() {
                @Override public void focusLost(FocusEvent e) { keys.clear(); }
            });
            MouseAdapter mouse = new MouseAdapter() {
                private int downX, downY;
                @Override public void mousePressed(MouseEvent e) {
                    mouseX = downX = e.getX(); mouseY = downY = e.getY(); requestFocusInWindow();
                }
                @Override public void mouseReleased(MouseEvent e) {
                    if (Math.abs(e.getX() - downX) > 4 || Math.abs(e.getY() - downY) > 4) return;
                    if (intro) {
                        for (int i = 0; i < introRows.length; i++)
                            if (introRows[i] != null && introRows[i].contains(e.getPoint())) {
                                intro = false;
                                onJump.accept(i);
                                requestFocusInWindow();
                                return;
                            }
                        return;
                    }
                    for (Object[] r : pinRects)
                        if (((Rectangle) r[0]).contains(e.getPoint())) { onPin.accept((Building) r[1]); return; }
                }
                @Override public void mouseMoved(MouseEvent e) {
                    int hover = -1;
                    if (intro) for (int i = 0; i < introRows.length; i++)
                        if (introRows[i] != null && introRows[i].contains(e.getPoint())) hover = i;
                    boolean pin = false;
                    if (!intro) for (Object[] r : pinRects) if (((Rectangle) r[0]).contains(e.getPoint())) pin = true;
                    setCursor(Cursor.getPredefinedCursor(hover >= 0 || pin ? Cursor.HAND_CURSOR : Cursor.DEFAULT_CURSOR));
                    introHover = hover;
                }
                @Override public void mouseDragged(MouseEvent e) {
                    if (flight != null || intro) return;
                    yaw -= (e.getX() - mouseX) * 0.005;
                    pitch = Math.max(-1.45, Math.min(0.75, pitch + (e.getY() - mouseY) * 0.003));
                    mouseX = e.getX(); mouseY = e.getY();
                }
            };
            addMouseListener(mouse);
            addMouseMotionListener(mouse);
            addMouseWheelListener(e -> {
                if (intro || inside) return;
                flight = null; focus = null;
                heightGoal = Math.max(EYE, Math.min(130, heightGoal * Math.exp(e.getPreciseWheelRotation() * 0.12)));
            });
        }

        boolean atAuditorium() {
            return AUDITORIUM != null && flight == null && AUDITORIUM.distanceTo(camX, camZ) < 8;
        }

        void enterHall() {
            inside = true;
            overview = true;
            seated = false;
            currentSeat = null;
            flight = null;
            focus = null;
            keys.clear();
            voice.stop();
            speaker = null;
            for (Walker p : renderer.scene.walkers) { p.talking = false; p.unspoken = false; }
            camX = 0;
            camZ = -6.4;
            camY = 5.0;
            yaw = 0;
            pitch = -0.32;
            velF = velS = 0;
            ambience.indoors = true;
            AUDITORIUM.visited = true;
            nearby = AUDITORIUM;
            onChange.run();
            requestFocusInWindow();
            repaint();
        }

        /** Back outside, at the auditorium entrance. */
        void leaveHall() {
            inside = false;
            overview = false;
            seated = false;
            currentSeat = null;
            ambience.indoors = false;
            camX = AUDITORIUM.x;
            camZ = AUDITORIUM.z + AUDITORIUM.d / 2 + 4.6;
            camY = EYE;
            yaw = Math.PI;
            pitch = 0.08;
            velF = velS = 0;
            onChange.run();
            requestFocusInWindow();
            repaint();
        }

        /** Getting up from a hall chair puts you back on the central stairs. */
        private void standUp() {
            if (inside && currentSeat != null) {
                camX = Math.signum(currentSeat.x) * 0.5;
                camZ = currentSeat.z;
            }
            seated = false;
            currentSeat = null;
        }

        Seat findNearbySeat() {
            Seat best = null;
            double minD = inside ? 3.0 : 2.4;
            for (Seat s : inside ? renderer.hall.seats : renderer.scene.seats) {
                double d = s.distanceTo(camX, camZ);
                if (d < minD) { minD = d; best = s; }
            }
            return best;
        }

        void toggleSit() {
            overview = false;
            if (seated) {
                standUp();
            } else {
                Seat s = findNearbySeat();
                if (inside && s == null) return; // no sitting on the floor indoors
                if (s != null) {
                    currentSeat = s;
                    camX = s.x;
                    camZ = s.z;
                    if (!Double.isNaN(s.yaw)) yaw = s.yaw;
                } else {
                    currentSeat = null;
                }
                seated = true;
                velF = velS = 0;
            }
            onChange.run();
            repaint();
        }

        void flyTo(Building b) {
            if (inside) leaveHall();
            seated = false;
            currentSeat = null;
            double dir = b.z > 0 ? -1 : 1;
            double standOff = Math.max(17, b.w * 0.8);
            double tx = b.x * 0.9;
            while (standOff > 6 && !free(tx, b.z + dir * (b.d / 2 + standOff))) standOff--;
            double tz = b.z + dir * (b.d / 2 + standOff);
                        if (b.name.equals("Meet-up Spots")) { tx = -30; tz = 44; }
            if (b.name.equals("Main Gate")) { tx = -42; tz = 0; }
            if (b.name.equals("Astronaut Sculpture")) { tx = 33; tz = 0; }
            if (b.name.equals("EPL LAB")) { tx = -10; tz = 62; }
            if (b.name.equals("MEC LAB")) { tx = 4; tz = 62; }
            if (b.name.equals("Outside Front Gate (NH-48)")) { tx = -80; tz = 0; }
            if (b.name.equals("Sports Ground")) { tx = 23; tz = 51; }
            if (b.name.equals("Steve Jobs Tech Centre")) { tx = -26; tz = 37.5; }
            double aim = Math.atan2(b.x - tx, b.z - tz);
            if (b.name.equals("Outside Front Gate (NH-48)")) aim = Math.PI / 2; // look east at the front gate
            double seconds = 1.2 + Math.hypot(tx - camX, tz - camZ) / 50;
            flight = new double[]{camX, camZ, yaw, tx, tz, aim, 0, seconds, camY, EYE, 0.08, pitch};
            heightGoal = EYE;
            focus = b;
            requestFocusInWindow();
        }

        /** Bird's-eye view over the whole campus. */
        void overview() {
            if (inside) leaveHall();
            seated = false;
            currentSeat = null;
            focus = null;
            heightGoal = 100;
            flight = new double[]{camX, camZ, yaw, 0, -85, 0, 0, 1.8 + Math.hypot(camX, camZ + 85) / 80, camY, 100, -0.85, pitch};
            requestFocusInWindow();
        }

        void reset() {
            heightGoal = EYE;
            if (inside) leaveHall();
            seated = false;
            currentSeat = null;
            focus = null;
            flight = null;
            camX = 0;
            camZ = -18;
            camY = EYE;
            yaw = 0;
            pitch = 0.05;
            requestFocusInWindow();
        }

        void update(double dt) {
            time += dt;
            if (intro) {
                double a = time * 0.06 + 0.8;
                camX = Math.sin(a) * 125;
                camZ = Math.cos(a) * 125 - 10;
                camY = 58;
                yaw = Math.atan2(-camX, -10 - camZ);
                pitch = -0.42;
                for (Walker p : renderer.scene.walkers) p.update(dt, 999, false);
                for (Bird b : renderer.scene.birds) b.update(dt, camX, camZ);
                ambience.day = renderer.day;
                onChange.run();
                repaint();
                return;
            }

            if (seated && (down(KeyEvent.VK_W) || down(KeyEvent.VK_UP) ||
                           down(KeyEvent.VK_S) || down(KeyEvent.VK_DOWN) ||
                           down(KeyEvent.VK_A) || down(KeyEvent.VK_D))) {
                standUp();
            }

            if (inside) {
                updateHall(dt);
                return;
            }

            if (flight != null) {
                double[] f = flight;
                f[6] = Math.min(1, f[6] + dt / f[7]);
                double s = f[6] * f[6] * (3 - 2 * f[6]), arc = Math.sin(Math.PI * s);
                camX = f[0] + (f[3] - f[0]) * s;
                camZ = f[1] + (f[4] - f[1]) * s;
                boolean low = f[9] < 5;
                camY = f[8] + (f[9] - f[8]) * s + (low ? arc * Math.min(22, 8 + Math.hypot(f[3] - f[0], f[4] - f[1]) * 0.25) : 0);
                yaw = f[2] + Math.atan2(Math.sin(f[5] - f[2]), Math.cos(f[5] - f[2])) * s;
                pitch = f[11] + (f[10] - f[11]) * s - (low ? arc * 0.3 : 0);
                velF = velS = 0;
                if (f[6] >= 1) flight = null;
            } else if (!seated) {
                double fwd = (down(KeyEvent.VK_W) || down(KeyEvent.VK_UP) ? 1 : 0)
                        - (down(KeyEvent.VK_S) || down(KeyEvent.VK_DOWN) ? 1 : 0);
                double side = (down(KeyEvent.VK_D) ? 1 : 0) - (down(KeyEvent.VK_A) ? 1 : 0);
                yaw += ((down(KeyEvent.VK_RIGHT) ? 1 : 0) - (down(KeyEvent.VK_LEFT) ? 1 : 0)) * 1.9 * dt;
                if (fwd != 0 || side != 0) focus = null;
                double speed = (down(KeyEvent.VK_SHIFT) ? 13 : 6.5) * (1 + (heightGoal - EYE) / 14), ease = Math.min(1, dt * 8);
                velF += (fwd * speed - velF) * ease;
                velS += (side * speed - velS) * ease;
                double dx = (Math.sin(yaw) * velF + Math.cos(yaw) * velS) * dt;
                double dz = (Math.cos(yaw) * velF - Math.sin(yaw) * velS) * dt;
                if (free(camX + dx, camZ)) camX += dx;
                if (free(camX, camZ + dz)) camZ += dz;
                double moving = Math.hypot(velF, velS);
                int before = (int) (bob / Math.PI);
                bob += moving * dt * 1.5;

                if (moving > 1 && (int) (bob / Math.PI) != before) {
                    ambience.stepMaterial = Renderer.material(camX, camZ);
                    ambience.steps++;
                }

                updateFeet();
                double targetY = feetY + heightGoal + (heightGoal > 12 ? 0 : Math.sin(bob) * 0.06 * Math.min(1, moving / 6));
                camY += (targetY - camY) * Math.min(1.0, dt * 8.0);
            } else {
                yaw += ((down(KeyEvent.VK_RIGHT) ? 1 : 0) - (down(KeyEvent.VK_LEFT) ? 1 : 0)) * 1.9 * dt;
                velF = velS = 0;
                double targetY = (currentSeat != null ? currentSeat.y + 0.68 : SIT_EYE_GROUND);
                camY += (targetY - camY) * Math.min(1.0, dt * 8.0);
                if (currentSeat != null) {
                    camX = currentSeat.x;
                    camZ = currentSeat.z;
                }
            }

            nearby = null;
            double best = 22;
            for (Building b : BUILDINGS) {
                double dist = b.distanceTo(camX, camZ);
                if (dist < best) { best = dist; nearby = b; }
            }
            if (focus != null) nearby = focus;
            if (nearby != null && flight == null) nearby.visited = true;

            for (Walker p : renderer.scene.walkers)
                p.update(dt, Math.hypot(p.x - camX, p.z - camZ) + (Math.abs(p.floorY - feetY) > 1.5 ? 999 : 0), flight == null);

            for (Bird b : renderer.scene.birds)
                b.update(dt, camX, camZ);

            ambience.day = renderer.day;
            double nearRiver = 0;   // no water any more
            ambience.fountain = nearRiver;
            Walker closest = listener();
            if (closest != null && closest.unspoken) {
                closest.unspoken = false;
                speaker = closest;
                int index = renderer.scene.walkers.indexOf(closest);
                voice.say(closest.reply, closest.comment, index % 2 == 0, Math.min(2, index / 2 - 1));
            } else if (speaker != null && !speaker.talking) {
                voice.stop();
                speaker = null;
            }
            onChange.run();
            repaint();
        }

        private void updateHall(double dt) {
            double turn = (down(KeyEvent.VK_RIGHT) ? 1 : 0) - (down(KeyEvent.VK_LEFT) ? 1 : 0);
            yaw += turn * 1.9 * dt;
            if (seated && currentSeat != null) {
                camX = currentSeat.x;
                camZ = currentSeat.z;
                camY += (currentSeat.y + 0.68 - camY) * Math.min(1.0, dt * 8.0);
                velF = velS = 0;
            } else {
                double fwd = (down(KeyEvent.VK_W) || down(KeyEvent.VK_UP) ? 1 : 0)
                        - (down(KeyEvent.VK_S) || down(KeyEvent.VK_DOWN) ? 1 : 0);
                double side = (down(KeyEvent.VK_D) ? 1 : 0) - (down(KeyEvent.VK_A) ? 1 : 0);
                if (overview && (fwd != 0 || side != 0)) {
                    overview = false;
                    pitch = 0;
                }
                double speed = down(KeyEvent.VK_SHIFT) ? 5 : 2.8, ease = Math.min(1, dt * 8);
                velF += (fwd * speed - velF) * ease;
                velS += (side * speed - velS) * ease;
                double dx = (Math.sin(yaw) * velF + Math.cos(yaw) * velS) * dt;
                double dz = (Math.cos(yaw) * velF - Math.sin(yaw) * velS) * dt;
                if (Hall.walkable(camX + dx, camZ)) camX += dx;
                if (Hall.walkable(camX, camZ + dz)) camZ += dz;
                double moving = Math.hypot(velF, velS);
                int before = (int) (bob / Math.PI);
                bob += moving * dt * 2.6;
                if (moving > 0.6 && (int) (bob / Math.PI) != before) {
                    ambience.stepMaterial = 2;
                    ambience.steps++;
                }
                double targetY = overview ? 5.0 : Hall.floorY(camX, camZ) + Hall.STAND_EYE
                        + Math.sin(bob) * 0.03 * Math.min(1, moving / 3);
                camY += (targetY - camY) * Math.min(1.0, dt * 8.0);
            }
            nearby = AUDITORIUM;
            ambience.day = renderer.day;
            ambience.fountain = 0;
            onChange.run();
            repaint();
        }

        private boolean down(int key) { return keys.contains(key); }

        Walker listener() {
            Walker closest = null;
            for (Walker p : renderer.scene.walkers)
                if (p.talking && (closest == null || Math.hypot(p.x - camX, p.z - camZ)
                        < Math.hypot(closest.x - camX, closest.z - camZ))) closest = p;
            return closest;
        }

        private static double rectDist(double x, double z, double xa, double xb, double za, double zb) {
            return Math.hypot(Math.max(Math.max(xa - x, x - xb), 0), Math.max(Math.max(za - z, z - zb), 0));
        }

        /** Distance from a point to the L-shaped College Shop footprint. */
        static double shopDistance(double x, double z) {
            return Math.min(rectDist(x, z, SHOP_X1, SHOP_X2, SHOP_Z1, SHOP_ZM), rectDist(x, z, SHOP_X1, SHOP_XV, SHOP_ZM, SHOP_Z2));
        }

        /** Follows the floors and the stairs of the Green Building; everywhere else the ground is at 0. */
        private void updateFeet() {
            if (heightGoal > 12 || !insideGreen(camX, camZ)) { feetY = 0; return; }
            double st = gbStair(camX, camZ, feetY);
            if (!Double.isNaN(st) && st >= 0) { feetY = st; return; }
            int level = Math.max(0, Math.min(3, (int) Math.round((feetY - 0.05) / 3.2)));
            feetY = gbFloorY(level);
        }

        int greenLevel() { return Math.max(0, Math.min(3, (int) Math.round((feetY - 0.05) / 3.2))); }

        /** Doorway and inside of the Green Building are open; walls, partitions and the stair well have their own rules. */
        private boolean greenFree(double x, double z) {
            boolean door = Math.abs(x - GB_DOOR_X) < GB_DOOR_HW - 0.45 && z >= GB_Z1 - 1.3 && z <= GB_Z1 + 0.6;
            boolean inside = x > GB_X1 + 0.45 && x < GB_X2 - 0.45 && z > GB_Z1 + 0.4 && z < GB_Z2 - 0.45;
            if (!door && !inside) return false;
            if (inside) {
                double st = gbStair(x, z, feetY);
                if (!Double.isNaN(st)) return st >= 0;
                for (double[] w : GB_WALLS) {
                    double dx = w[2] - w[0], dz = w[3] - w[1], t = Math.max(0, Math.min(1, ((x - w[0]) * dx + (z - w[1]) * dz) / (dx * dx + dz * dz)));
                    if (Math.hypot(x - (w[0] + t * dx), z - (w[1] + t * dz)) < 0.3) return false;
                }
            }
            return true;
        }

        private boolean free(double x, double z) {
            if (heightGoal > 12) return Math.abs(x) < 140 && Math.abs(z) < 150; // flying above the walls
            boolean insideCampus = x >= -63 && x <= 100 && z >= -67 && z <= 85;
            boolean gateCorridor = x >= -71.5 && x <= -58.0 && Math.abs(z) <= 4.8;
            boolean outsideGate = x >= -96.0 && x <= -71.0 && Math.abs(z) <= 60.0;
            boolean hostelGate = false, hostelYard = false;
            if (!insideCampus && !gateCorridor && !outsideGate && !hostelGate && !hostelYard) return false;
            // Respect the NH-48 concrete median barriers except at the pedestrian crosswalk (|z| <= 5)
            if (x > -84.1 && x < -81.9 && Math.abs(z) > 5.0) return false;
            for (Building b : BUILDINGS) {
                if (!b.hangout && b.distanceTo(x, z) < 1.2) {
                    if (b.name.equals("College Shop")) continue;       // the L-shaped shop is checked below
                    if (b.name.equals("Green Building")) { if (!greenFree(x, z)) return false; continue; }
                    return false;
                }
            }
            if (shopDistance(x, z) < 1.2) {                          // walk-in L-shaped shop: the door and inside are open
                boolean door = Math.abs(x - SHOP_DOOR_X) < 1.2 && z >= SHOP_Z1 - 1.2 && z <= SHOP_Z1 + 0.9;
                boolean inH = x > SHOP_X1 + 0.45 && x < SHOP_X2 - 0.45 && z > SHOP_Z1 + 0.45 && z < SHOP_ZM - 0.45;
                boolean inV = x > SHOP_X1 + 0.45 && x < SHOP_XV - 0.45 && z > SHOP_ZM - 0.5 && z < SHOP_Z2 - 0.45;
                if (!door && !inH && !inV) return false;
            }
            int level = greenLevel();
            for (double[] obs : renderer.scene.obstacles) {
                if (obs.length > 3 && (int) obs[3] != level) continue;          // furniture belongs to one floor
                if (Math.hypot(x - obs[0], z - obs[1]) < obs[2]) return false;
            }
            return true;
        }

        @Override protected void paintComponent(Graphics g0) {
            super.paintComponent(g0);
            Graphics2D g = (Graphics2D) g0.create();
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            int w = getWidth(), h = getHeight();
            if (vrMode) {
                g.setColor(Color.BLACK);
                g.fillRect(0, 0, w, h);
                int half = w / 2;
                drawEye(g, 8, 8, half - 12, h - 16, -0.032);
                drawEye(g, half + 4, 8, half - 12, h - 16, 0.032);
            } else {
                drawEye(g, 0, 0, w, h, 0);
            }
            if (intro) {
                drawIntro(g, w, h);
            } else {
                if (!inside) drawMiniMap(g, w);
                drawHud(g, w, h);
            }
            g.dispose();
        }

        private void drawEye(Graphics2D g, int ox, int oy, int w, int h, double eyeShift) {
            if (w < 2 || h < 2) return;
            double scale = Math.min(1, Math.sqrt(520_000.0 / ((double) w * h)));
            int rw = Math.max(2, (int) (w * scale)), rh = Math.max(2, (int) (h * scale));
            if (frame == null || frame.getWidth() != rw || frame.getHeight() != rh) {
                frame = new BufferedImage(rw, rh, BufferedImage.TYPE_INT_RGB);
                depth = new float[rw * rh];
            }
            int[] px = ((DataBufferInt) frame.getRaster().getDataBuffer()).getData();
            double eyeX = camX + Math.cos(yaw) * eyeShift, eyeZ = camZ - Math.sin(yaw) * eyeShift;
            if (inside) renderer.renderHall(px, depth, rw, rh, eyeX, camY, eyeZ, yaw, pitch);
            else renderer.render(px, depth, rw, rh, eyeX, camY, eyeZ, yaw, pitch, time);
            Shape old = g.getClip();
            if (vrMode) g.clip(new java.awt.geom.RoundRectangle2D.Double(ox, oy, w, h, 90, 90));
            g.drawImage(frame, ox, oy, w, h, null);
            if (!inside) drawComments((Graphics2D) g.create(ox, oy, w, h), w, h, eyeShift, scale);
            if (!inside && !vrMode && !intro && !(heightGoal <= 12 && insideGreen(camX, camZ))) drawPins(g, w, h);
            g.setClip(old);
        }

        private void drawComments(Graphics2D g, int w, int h, double eyeShift, double scale) {
            double cos = Math.cos(yaw), sin = Math.sin(yaw);
            double focal = Math.max(w * 0.72, h * 0.85), horizon = h / 2.0 + pitch * focal;
            List<Walker> near = new ArrayList<>();
            for (Walker p : renderer.scene.walkers) if (p.talking) near.add(p);
            near.sort(Comparator.comparingDouble((Walker p) -> -Math.hypot(p.x - camX, p.z - camZ)));
            g.setFont(new Font("SansSerif", Font.PLAIN, vrMode ? 12 : 14));
            FontMetrics fm = g.getFontMetrics();
            int unseenY = 60;
            for (Walker p : near) {
                double dx = p.x - camX - cos * eyeShift, dz = p.z - camZ + sin * eyeShift;
                double right = dx * cos - dz * sin, ahead = dx * sin + dz * cos;
                double sx = w / 2.0 + right / ahead * focal;
                boolean inView = ahead > 0.5 && sx > 0 && sx < w;
                int width = Math.min(240, w - 40);
                List<String> lines = new ArrayList<>();
                if (!p.reply.isEmpty()) lines.addAll(wrap("You: " + p.reply, fm, width));
                lines.addAll(wrap(p.comment, fm, width));
                int tw = fm.stringWidth(p.name + ":");
                for (String line : lines) tw = Math.max(tw, fm.stringWidth(line));
                int bw = tw + 24, lh = fm.getHeight(), bh = lh * (lines.size() + 1) + 14;
                int bx, by;
                String who = p.name;
                if (inView) {
                    double headY = horizon - (p.floorY + 2.05 - camY) / ahead * focal;
                    bx = (int) Math.max(8, Math.min(w - bw - 8, sx - bw / 2.0));
                    by = (int) Math.max(8, Math.min(h - bh - 100, headY - bh - 12));
                } else {
                    who += right < 0 ? " (on your left)" : " (on your right)";
                    if (ahead < 0 && Math.abs(right) < -ahead) who = p.name + " (behind you)";
                    bw = Math.max(bw, fm.stringWidth(who + ":") + 36);
                    bx = right < 0 ? 12 : w - bw - 12;
                    by = vrMode ? unseenY : unseenY + 130;
                    unseenY += bh + 10;
                }
                g.setColor(new Color(255, 255, 255, 235));
                g.fillRoundRect(bx, by, bw, bh, 18, 18);
                if (inView) {
                    int tip = (int) Math.max(bx + 16, Math.min(bx + bw - 16, sx));
                    g.fillPolygon(new int[]{tip - 8, tip + 8, tip},
                            new int[]{by + bh, by + bh, by + bh + 10}, 3);
                }
                g.setFont(g.getFont().deriveFont(Font.BOLD));
                g.setColor(new Color(20, 100, 170));
                g.drawString(who + ":", bx + 12, by + 7 + fm.getAscent());
                g.setFont(g.getFont().deriveFont(Font.PLAIN));
                g.setColor(new Color(25, 30, 40));
                for (int i = 0; i < lines.size(); i++)
                    g.drawString(lines.get(i), bx + 12, by + 7 + fm.getAscent() + lh * (i + 1));
            }
            g.dispose();
        }

        /** Name tags over the buildings, like pins on a map. Click one to fly there. */
        private void drawPins(Graphics2D g, int w, int h) {
            pinRects.clear();
            double cos = Math.cos(yaw), sin = Math.sin(yaw);
            double focal = Math.max(w * 0.72, h * 0.85), horizon = h / 2.0 + pitch * focal;
            g.setFont(new Font("SansSerif", Font.BOLD, 12));
            FontMetrics fm = g.getFontMetrics();
            List<Object[]> shown = new ArrayList<>();
            for (Building b : BUILDINGS) {
                double dx = b.x - camX, dz = b.z - camZ;
                double right = dx * cos - dz * sin, ahead = dx * sin + dz * cos;
                double dist = Math.hypot(dx, dz);
                if (ahead < 2 || (camY < 15 && dist > 70)) continue;
                double sx = w / 2.0 + right / ahead * focal, sy = horizon - (b.h + 3 - camY) / ahead * focal;
                if (sx < 0 || sx > w || sy < 20 || sy > h - 60) continue;
                shown.add(new Object[]{b, sx, sy, dist});
            }
            shown.sort(Comparator.comparingDouble(o -> -(double) o[3]));   // far first, near ones on top
            for (Object[] o : shown) {
                Building b = (Building) o[0];
                int tw = fm.stringWidth(b.name), bw = tw + 20, bh = 22;
                int bx = (int) ((double) o[1] - bw / 2.0), by = (int) ((double) o[2] - bh / 2.0);
                g.setColor(new Color(231, 227, 216, b == nearby ? 245 : 220));
                g.fillRoundRect(bx, by, bw, bh, bh, bh);
                g.setColor(b == nearby ? ACCENT : new Color(35, 36, 31, 60));
                g.drawRoundRect(bx, by, bw, bh, bh, bh);
                g.setColor(b == nearby ? ACCENT : TEXT);
                g.drawString(b.name, bx + 10, by + 15);
                pinRects.add(new Object[]{new Rectangle(bx, by, bw, bh), b});
            }
        }

        private void drawIntro(Graphics2D g, int w, int h) {
            int pw = (int) Math.min(w * 0.62, 640);
            int x = Math.max(28, (int) (w * 0.05)), colW = Math.min(480, (int) (pw * 0.78));
            int solid = x + colW + 24;
            g.setPaint(new GradientPaint(solid, 0, BG, solid + 170, 0, new Color(231, 227, 216, 0)));
            g.fillRect(solid, 0, 170, h);
            g.setColor(BG);
            g.fillRect(0, 0, solid, h);
            int big = Math.max(40, Math.min(78, (int) (w * 0.055)));
            int total = 14 + 12 + big * 2 + 26 + 90 + 26 + 4 * 54 + 80;
            int y = Math.max(40, (h - total) / 2);
            g.setFont(new Font("SansSerif", Font.PLAIN, 12));
            g.setColor(SOFT);
            StringBuilder eye = new StringBuilder();
            for (char c : "RIT / DESKTOP STUDY".toCharArray()) eye.append(c).append(' ');
            g.drawString(eye.toString().trim(), x, y + 12);
            y += 36;
            g.setFont(new Font("SansSerif", Font.BOLD, big));
            g.setColor(TEXT);
            g.drawString("A place to", x, y + big - 8);
            g.drawString("explore.", x, y + big * 2 - 14);
            y += big * 2 + 10;
            g.setFont(new Font("SansSerif", Font.PLAIN, 15));
            g.setColor(SOFT);
            FontMetrics fm = g.getFontMetrics();
            for (String line : wrap("A walkable 3D model of Rajalakshmi Institute of Technology, Kuthambakkam, Chennai. "
                    + "Walk in from the entrance, look down from above, and find the blocks.", fm, colW)) {
                g.drawString(line, x, y + 16);
                y += 23;
            }
            y += 20;
            String[][] rows = {{"Main Gate", "NH-48 entrance"}, {"Green Building", "4 floors"},
                    {"C-Block", "7 floors"}, {"Overnight tour", "9 PM, lamps on"}};
            g.setColor(LINE);
            g.drawLine(x, y, x + colW, y);
            for (int i = 0; i < rows.length; i++) {
                introRows[i] = new Rectangle(x, y, colW, 54);
                boolean hot = i == introHover;
                int off = hot ? 10 : 0;
                g.setFont(new Font("SansSerif", Font.BOLD, 20));
                g.setColor(hot ? ACCENT : TEXT);
                g.drawString(rows[i][0], x + off, y + 34);
                g.setFont(new Font("SansSerif", Font.PLAIN, 12));
                g.setColor(SOFT);
                int sw = g.getFontMetrics().stringWidth(rows[i][1]);
                g.drawString(rows[i][1], x + colW - sw - 2, y + 33);
                y += 54;
                g.setColor(LINE);
                g.drawLine(x, y, x + colW, y);
            }
            y += 30;
            g.setColor(SEAT_ACCENT);
            g.fillOval(x, y - 9, 9, 9);
            g.setFont(new Font("SansSerif", Font.PLAIN, 13));
            g.setColor(SOFT);
            g.drawString("Campus ready", x + 18, y);
            g.setFont(new Font("SansSerif", Font.PLAIN, 11));
            y += 26;
            for (String line : wrap("Building names follow the college's published material. Positions, sizes and timings are illustrative, not surveyed.",
                    g.getFontMetrics(), colW)) {
                g.drawString(line, x, y);
                y += 15;
            }
        }

        private static List<String> wrap(String text, FontMetrics fm, int width) {
            List<String> lines = new ArrayList<>();
            String line = "";
            for (String word : text.split(" ")) {
                String longer = line.isEmpty() ? word : line + " " + word;
                if (!line.isEmpty() && fm.stringWidth(longer) > width) {
                    lines.add(line);
                    line = word;
                } else line = longer;
            }
            lines.add(line);
            return lines;
        }

        private void drawMiniMap(Graphics2D g, int w) {
            int size = 160, left = w - size - 12, top = 12;
            double k = size / 215.0;
            int cx = left + size / 2 + 12, cy = top + size / 2;
            g.setColor(new Color(20, 45, 30, 200));
            g.fillRoundRect(left, top, size, size, 16, 16);

            // Show NH-48 highway on west
            g.setColor(new Color(80, 82, 88, 220));
            g.fillRect((int) (cx - 93 * k), top + 4, Math.max(8, (int) (20 * k)), size - 8);

            g.setColor(new Color(190, 178, 156));            // curved path behind the B-Block
            for (int i = 0; i + 1 < PATH.length; i++)
                g.drawLine((int) (cx + PATH[i][0] * k), (int) (cy - PATH[i][1] * k), (int) (cx + PATH[i + 1][0] * k), (int) (cy - PATH[i + 1][1] * k));
            g.setColor(new Color(150, 150, 155));
            g.fillRect((int) (cx - 4 * k), (int) (cy - 41 * k), (int) (8 * k), (int) (41 * k));
            g.fillRect((int) (cx - 55 * k), (int) (cy - 4 * k), (int) (99 * k), (int) (8 * k));


            for (Building b : BUILDINGS) {
                if (b == nearby) g.setColor(ACCENT);
                else if (b.hangout) g.setColor(new Color(0x60B080));
                else g.setColor(new Color(b.wall));

                g.fillRect((int) (cx + (b.x - b.w / 2) * k), (int) (cy - (b.z + b.d / 2) * k),
                        Math.max(3, (int) (b.w * k)), Math.max(3, (int) (b.d * k)));
            }

            Graphics2D a = (Graphics2D) g.create();
            a.translate(cx + camX * k, cy - camZ * k);
            a.rotate(yaw);
            a.setColor(seated ? SEAT_ACCENT : Color.WHITE);
            a.fillPolygon(new int[]{0, -6, 6}, new int[]{-9, 6, 6}, 3);
            a.dispose();
        }

        boolean nearKiosk() {
            return false;   // the canteen kiosk is not on the campus any more
        }

        /** Automatic bill generator: picks a random order from the canteen menu and totals it with 5% GST. */
        void generateBill() {
            billLines.clear();
            int items = 3 + billRng.nextInt(3);
            List<Integer> pool = new ArrayList<>();
            for (int i = 0; i < MENU.length; i++) pool.add(i);
            Collections.shuffle(pool, billRng);
            billSub = 0;
            for (int k = 0; k < items; k++) {
                String[] m = MENU[pool.get(k)];
                int qty = 1 + billRng.nextInt(3), price = Integer.parseInt(m[1]);
                billLines.add(new String[]{m[0], String.valueOf(qty), String.format("%.2f", (double) price),
                        String.format("%.2f", (double) price * qty)});
                billSub += price * qty;
            }
            billTax = Math.round(billSub * 5) / 100.0;
            billTotal = billSub + billTax;
            billNo = "RIT-" + (10000 + billRng.nextInt(90000));
            billOpen = true;
        }

        private void drawBill(Graphics2D g, int w, int h) {
            int bw = 330, lineH = 20, bh = 240 + billLines.size() * lineH;
            int x = w / 2 - bw / 2, y = Math.max(50, h / 2 - bh / 2 - 20);
            g.setColor(new Color(0, 0, 0, 60));
            g.fillRoundRect(x + 5, y + 6, bw, bh, 10, 10);
            g.setColor(new Color(252, 250, 243));
            g.fillRoundRect(x, y, bw, bh, 10, 10);
            g.setColor(new Color(60, 60, 58));
            g.drawRoundRect(x, y, bw, bh, 10, 10);
            Font mono = new Font(Font.MONOSPACED, Font.PLAIN, 13);
            g.setFont(new Font(Font.MONOSPACED, Font.BOLD, 15));
            centred(g, "RIT CANTEEN - AUTO BILL", x + bw / 2, y + 26);
            g.setFont(mono);
            centred(g, "Rajalakshmi Institute of Technology", x + bw / 2, y + 44);
            g.drawString("Bill No: " + billNo, x + 16, y + 68);
            String when = java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("dd-MM-yyyy HH:mm"));
            g.drawString(when, x + bw - 16 - g.getFontMetrics().stringWidth(when), y + 68);
            g.drawLine(x + 12, y + 78, x + bw - 12, y + 78);
            g.drawString("Item", x + 16, y + 96); g.drawString("Qty", x + 160, y + 96);
            g.drawString("Rate", x + 205, y + 96); g.drawString("Amount", x + 255, y + 96);
            g.drawLine(x + 12, y + 102, x + bw - 12, y + 102);
            int yy = y + 102 + lineH;
            for (String[] l : billLines) {
                g.drawString(l[0], x + 16, yy); g.drawString(l[1], x + 168, yy);
                g.drawString(l[2], x + 205, yy); g.drawString(l[3], x + 262, yy);
                yy += lineH;
            }
            g.drawLine(x + 12, yy - 12, x + bw - 12, yy - 12);
            g.drawString("Sub total", x + 160, yy + 6); g.drawString(String.format("%.2f", billSub), x + 262, yy + 6);
            g.drawString("GST 5%", x + 160, yy + 26); g.drawString(String.format("%.2f", billTax), x + 262, yy + 26);
            g.setFont(new Font(Font.MONOSPACED, Font.BOLD, 15));
            g.drawString("TOTAL (Rs.)", x + 130, yy + 52); g.drawString(String.format("%.2f", billTotal), x + 254, yy + 52);
            g.setFont(mono);
            centred(g, "Thank you! Visit again.", x + bw / 2, yy + 76);
            centred(g, "[B] new bill     [Esc] close", x + bw / 2, yy + 96);
        }

        private void centred(Graphics2D g, String s, int cx, int y) {
            g.drawString(s, cx - g.getFontMetrics().stringWidth(s) / 2, y);
        }

        private void drawHud(Graphics2D g, int w, int h) {
            g.setFont(new Font("SansSerif", Font.PLAIN, 13));
            if (billOpen && !nearKiosk()) billOpen = false;
            if (billOpen) { drawBill(g, w, h); return; }
            if (nearKiosk()) {
                banner(g, "Automatic Bill Generator  -  press [B] to generate a bill", w / 2, h - 52, ACCENT);
                return;
            }

            if (!inside && heightGoal <= 12 && insideGreen(camX, camZ))
                banner(g, "Green Building  -  " + GB_FLOOR_NAMES[greenLevel()] + "   (stairs: east end of the hall)", w / 2, 34, ACCENT);
            Seat nearSeat = findNearbySeat();
            if (inside) {
                String hint = seated && currentSeat != null
                        ? "Seated on " + currentSeat.name + "  -  C or W/S to stand up,  E to go outside"
                        : nearSeat != null ? "Wozniak Auditorium  -  [C] sit on " + nearSeat.name + ",  [E] go outside"
                        : "Wozniak Auditorium  -  walk to the central stairs,  [E] go outside";
                banner(g, hint, w / 2, h - 52, seated ? SEAT_ACCENT : ACCENT);
            } else if (atAuditorium() && !seated) {
                banner(g, "Press [E] to go inside the Wozniak Auditorium", w / 2, h - 52,
                        ACCENT);
            } else if (seated) {
                String seatDesc = currentSeat != null ? ("on " + currentSeat.name) : "on the lawn";
                banner(g, "Seated " + seatDesc + "  -  Press C, Space or W/S to stand up",
                        w / 2, h - 52, SEAT_ACCENT);
            } else if (nearSeat != null) {
                banner(g, "Press [C] or click 'Sit Down' to sit on " + nearSeat.name,
                        w / 2, h - 52, ACCENT);
            } else if (nearby != null) {
                banner(g, "You are near: " + nearby.name + "  -  [C] Sit on lawn",
                        w / 2, h - 52, ACCENT);
            }

        }

        private void banner(Graphics2D g, String s, int cx, int y, Color c) {
            int tw = g.getFontMetrics().stringWidth(s);
            g.setColor(new Color(231, 227, 216, 232));
            g.fillRoundRect(cx - tw / 2 - 12, y - 18, tw + 24, 28, 14, 14);
            g.setColor(new Color(35, 36, 31, 50));
            g.drawRoundRect(cx - tw / 2 - 12, y - 18, tw + 23, 27, 14, 14);
            g.setColor(c == TEXT || c == SEAT_ACCENT || c == ACCENT ? c : TEXT);
            g.drawString(s, cx - tw / 2, y + 1);
        }
    }

    // =====================================================================
    //  Main window (UI / UX)
    // =====================================================================
    final WorldView view = new WorldView();
    private final DefaultListModel<Building> listModel = new DefaultListModel<>();
    private final JList<Building> list = new JList<>(listModel);
    private final JTextField search = new JTextField();
    private JSlider timeSlider;
    private final JTextArea details = new JTextArea();
    private final JProgressBar progress = new JProgressBar(0, BUILDINGS.size());
    private final JToggleButton tourButton = new JToggleButton("Start Guided Tour");
    private final JToggleButton sitButton = new JToggleButton("Sit Down");
    private final JButton hallButton = new JButton("Go Inside Auditorium");
    private final javax.swing.Timer tourTimer;
    private final JTextField replyField = new JTextField();
    private final JLabel replyLabel = new JLabel();
    private final List<JComponent> replyControls = new ArrayList<>();
    private static final String[] QUICK_REPLIES = {
        "Hello!", "Where is the College Shop?", "Tell me about the highway!", "Thank you!"
    };
    private int tourIndex = 0;
    private Building shown;
    private int visitedShown = -1;
    private long last = System.nanoTime();

    VRCampusExplorer() {
        super("VR Campus Explorer - Rajalakshmi Institute of Technology");
        setDefaultCloseOperation(EXIT_ON_CLOSE);
        setLayout(new BorderLayout());
        getContentPane().setBackground(BG);

        for (Building b : BUILDINGS) listModel.addElement(b);
        JLabel title = new JLabel("RIT Campus");
        title.setFont(new Font("SansSerif", Font.BOLD, 20));
        title.setForeground(TEXT);
        JPanel header = new JPanel(new BorderLayout());
        header.setBackground(BG);
        header.setBorder(new EmptyBorder(10, 14, 10, 14));
        header.add(title, BorderLayout.WEST);

        JPanel toolbar = new JPanel(new FlowLayout(FlowLayout.RIGHT, 8, 0));
        toolbar.setOpaque(false);
        JLabel clock = new JLabel("Time 11:00");
        clock.setForeground(TEXT);
        JSlider time = timeSlider = new JSlider(12, 44, 22);
        time.setPreferredSize(new Dimension(120, 24));
        time.setOpaque(false);
        time.setFocusable(false);
        time.addChangeListener(e -> {
            int v = time.getValue();
            clock.setText(String.format("Time %d:%02d", v / 2, v % 2 * 30));
            view.renderer.setHour(v / 2.0);
        });
        toolbar.add(clock);
        toolbar.add(time);

        sitButton.setFocusable(false);
        sitButton.addActionListener(e -> {
            view.toggleSit();
            view.requestFocusInWindow();
        });
        toolbar.add(sitButton);

        JToggleButton vr = new JToggleButton("VR Split View");
        vr.addActionListener(e -> { view.vrMode = vr.isSelected(); view.requestFocusInWindow(); });
        JButton over = new JButton("Overview");
        over.addActionListener(e -> { stopTour(); view.overview(); });
        JButton reset = new JButton("Reset Position");
        reset.addActionListener(e -> { stopTour(); view.reset(); });
        JButton help = new JButton("Help");
        help.addActionListener(e -> showHelp());
        JToggleButton sound = new JToggleButton("Sound", true);
        sound.addActionListener(e -> view.ambience.on = sound.isSelected());
        JToggleButton voices = new JToggleButton("Voice", true);
        voices.addActionListener(e -> {
            if (!voices.isSelected()) view.voice.stop();
            view.voice.on = voices.isSelected();
        });
        for (AbstractButton b : new AbstractButton[]{over, sound, voices, vr, reset, help}) {
            b.setFocusable(false);
            toolbar.add(b);
        }
        header.add(toolbar, BorderLayout.EAST);

        JPanel side = new JPanel(new BorderLayout(0, 10));
        side.setBackground(PANEL);
        side.setBorder(new EmptyBorder(12, 12, 12, 12));
        side.setPreferredSize(new Dimension(265, 0));

        list.setBackground(PANEL);
        list.setForeground(TEXT);
        list.setSelectionBackground(ACCENT);
        list.setSelectionForeground(BG);
        list.setFont(new Font("SansSerif", Font.PLAIN, 13));
        list.setFixedCellHeight(28);
        list.setSelectionMode(ListSelectionModel.SINGLE_SELECTION);
        list.setFocusable(false);
        list.addMouseListener(new MouseAdapter() {
            @Override public void mouseClicked(MouseEvent e) {
                Building b = list.getSelectedValue();
                if (b != null) { stopTour(); view.flyTo(b); showDetails(b); }
            }
        });

        JLabel places = new JLabel("Campus Places & Hangouts");
        places.setFont(new Font("SansSerif", Font.BOLD, 13));
        places.setForeground(ACCENT);
        JPanel top = new JPanel(new BorderLayout(0, 6));
        top.setOpaque(false);
        JPanel head = new JPanel(new BorderLayout(0, 6));
        head.setOpaque(false);
        search.setToolTipText("Search places");
        search.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createLineBorder(LINE), new EmptyBorder(5, 8, 5, 8)));
        head.add(places, BorderLayout.NORTH);
        head.add(search, BorderLayout.CENTER);
        top.add(head, BorderLayout.NORTH);
        top.add(new JScrollPane(list), BorderLayout.CENTER);
        top.setPreferredSize(new Dimension(240, 240));

        details.setEditable(false);
        details.setFocusable(false);
        details.setLineWrap(true);
        details.setWrapStyleWord(true);
        details.setBackground(BG);
        details.setForeground(TEXT);
        details.setFont(new Font("SansSerif", Font.PLAIN, 13));
        details.setBorder(new EmptyBorder(10, 10, 10, 10));
        details.setText("Welcome to Rajalakshmi Institute of Technology, Kuthambakkam, Chennai! Walk around the campus, spot the NH-48 highway, or click any place to travel there.");

        progress.setStringPainted(true);
        tourButton.setFocusable(false);
        tourButton.addActionListener(e -> { if (tourButton.isSelected()) startTour(); else stopTour(); });
        hallButton.setFocusable(false);
        hallButton.addActionListener(e -> {
            stopTour();
            if (view.inside) view.leaveHall();
            else {
                view.enterHall();
                list.setSelectedValue(WorldView.AUDITORIUM, true);
                showDetails(WorldView.AUDITORIUM);
            }
        });
        JPanel bottom = new JPanel(new GridLayout(WorldView.AUDITORIUM != null ? 3 : 2, 1, 0, 8));
        bottom.setOpaque(false);
        if (WorldView.AUDITORIUM != null) bottom.add(hallButton);
        bottom.add(progress);
        bottom.add(tourButton);

        side.add(top, BorderLayout.NORTH);
        side.add(new JScrollPane(details), BorderLayout.CENTER);
        side.add(bottom, BorderLayout.SOUTH);

        add(header, BorderLayout.NORTH);
        // left panel removed: the 3D view fills the window (side panel is built but not shown)
        JPanel centre = new JPanel(new BorderLayout());
        centre.add(view, BorderLayout.CENTER);
        centre.add(buildReplyBar(), BorderLayout.SOUTH);
        add(centre, BorderLayout.CENTER);

        tourTimer = new javax.swing.Timer(7000, e -> nextTourStop());
        view.onChange = this::refresh;
        view.onPin = b -> { stopTour(); view.flyTo(b); showDetails(b); };
        view.onJump = i -> {
            stopTour();
            switch (i) {
                case 0: view.onPin.accept(BUILDINGS.stream().filter(b -> b.name.equals("Main Gate")).findFirst().get()); break;
                case 1: view.onPin.accept(BUILDINGS.stream().filter(b -> b.name.equals("Green Building")).findFirst().get()); break;
                case 2: view.onPin.accept(BUILDINGS.stream().filter(b -> b.name.equals("C-Block")).findFirst().get()); break;
                default: timeSlider.setValue(42); startTour(); break;
            }
        };
        search.getDocument().addDocumentListener(new javax.swing.event.DocumentListener() {
            void filter() {
                String q = search.getText().trim().toLowerCase();
                Building keep = list.getSelectedValue();
                listModel.clear();
                for (Building b : BUILDINGS) if (b.name.toLowerCase().contains(q)) listModel.addElement(b);
                if (keep != null) list.setSelectedValue(keep, true);
            }
            public void insertUpdate(javax.swing.event.DocumentEvent e) { filter(); }
            public void removeUpdate(javax.swing.event.DocumentEvent e) { filter(); }
            public void changedUpdate(javax.swing.event.DocumentEvent e) { filter(); }
        });
        styleAll(getContentPane());

        setSize(1240, 780);
        setMinimumSize(new Dimension(980, 620));
        setLocationRelativeTo(null);
        view.ambience.start();
        view.voice.start();
        new javax.swing.Timer(25, e -> {
            long now = System.nanoTime();
            view.update(Math.min(0.1, (now - last) / 1e9));
            last = now;
        }).start();
    }

    /** Flat beige look for buttons, fields and panels. */
    private void styleAll(Container c) {
        for (Component k : c.getComponents()) {
            if (k instanceof AbstractButton) {
                AbstractButton b = (AbstractButton) k;
                b.setFocusPainted(false);
                b.setForeground(TEXT);
                b.setBackground(PANEL);
                b.setOpaque(true);
                if (b instanceof JToggleButton) b.addChangeListener(e -> {
                    b.setBackground(b.isSelected() ? new Color(213, 207, 190) : PANEL);
                });
                b.setBorder(BorderFactory.createCompoundBorder(
                        BorderFactory.createLineBorder(LINE), new EmptyBorder(5, 11, 5, 11)));
            } else if (k instanceof JTextField) {
                k.setBackground(Color.WHITE);
                k.setForeground(TEXT);
            } else if (k instanceof JProgressBar) {
                k.setForeground(SEAT_ACCENT);
                k.setBackground(LINE);
            } else if (k instanceof JScrollPane) {
                ((JScrollPane) k).setBorder(BorderFactory.createLineBorder(LINE));
            }
            if (k instanceof Container) styleAll((Container) k);
        }
    }

    private JPanel buildReplyBar() {
        JPanel quick = new JPanel(new FlowLayout(FlowLayout.LEFT, 6, 0));
        quick.setOpaque(false);
        replyLabel.setForeground(TEXT);
        quick.add(replyLabel);
        for (int i = 0; i < QUICK_REPLIES.length; i++) {
            String text = QUICK_REPLIES[i];
            JButton b = new JButton((i + 1) + ". " + text);
            b.setFocusable(false);
            b.addActionListener(e -> sendReply(text));
            quick.add(b);
            replyControls.add(b);
        }
        JButton send = new JButton("Reply");
        send.setFocusable(false);
        send.addActionListener(e -> sendReply(replyField.getText()));
        replyField.addActionListener(e -> sendReply(replyField.getText()));
        replyControls.add(replyField);
        replyControls.add(send);

        JPanel typing = new JPanel(new BorderLayout(6, 0));
        typing.setOpaque(false);
        typing.add(replyField, BorderLayout.CENTER);
        typing.add(send, BorderLayout.EAST);

        JPanel bar = new JPanel(new GridLayout(2, 1, 0, 6));
        bar.setBackground(PANEL);
        bar.setBorder(new EmptyBorder(8, 8, 8, 8));
        bar.add(quick);
        bar.add(typing);

        view.addKeyListener(new KeyAdapter() {
            @Override public void keyPressed(KeyEvent e) {
                int i = e.getKeyCode() - KeyEvent.VK_1;
                if (i >= 0 && i < QUICK_REPLIES.length) sendReply(QUICK_REPLIES[i]);
                if (e.getKeyCode() == KeyEvent.VK_ENTER && replyField.isEnabled()) replyField.requestFocusInWindow();
            }
        });
        updateReplyBar();
        for (JComponent c : replyControls) c.setEnabled(false);
        return bar;
    }

    private void sendReply(String text) {
        Walker person = view.listener();
        if (person == null || text.trim().isEmpty()) return;
        person.hear(text.trim());
        replyField.setText("");
        view.requestFocusInWindow();
    }

    private void updateReplyBar() {
        Walker person = view.listener();
        String label = person == null ? "Walk up to a person to chat."
                : "Reply to " + person.name + ":";
        if (label.equals(replyLabel.getText())) return;
        replyLabel.setText(label);
        replyLabel.getParent().revalidate();
        for (JComponent c : replyControls) c.setEnabled(person != null);
        if (person == null && replyField.isFocusOwner()) view.requestFocusInWindow();
        replyField.setText("");
    }

    private void refresh() {
        updateReplyBar();
        hallButton.setText(view.inside ? "Exit Auditorium" : "Go Inside Auditorium");

        sitButton.setSelected(view.seated);
        sitButton.setText(view.seated ? "Stand Up" : "Sit Down");
        sitButton.setBackground(view.seated ? new Color(190, 214, 190) : PANEL);

        if (view.flight == null && view.nearby != null && view.nearby != shown) {
            showDetails(view.nearby);
            list.setSelectedValue(view.nearby, true);
        }
        int count = (int) BUILDINGS.stream().filter(b -> b.visited).count();
        if (count != visitedShown) {
            visitedShown = count;
            progress.setValue(count);
            progress.setString("Visited " + count + " of " + BUILDINGS.size());
            list.repaint();
        }
    }

    private void showDetails(Building b) {
        shown = b;
        String typeTag = b.hangout ? "[HANGOUT PLACE]" : "[BUILDING]";
        details.setText(b.name.toUpperCase() + "  " + typeTag + "\n\n"
                + b.info + "\n\nTimings: " + b.hours);
        details.setCaretPosition(0);
    }

    private void startTour() {
        tourIndex = 0;
        tourButton.setText("Stop Guided Tour");
        nextTourStop();
        tourTimer.restart();
    }

    private void nextTourStop() {
        if (tourIndex >= BUILDINGS.size()) {
            stopTour();
            JOptionPane.showMessageDialog(this, "Tour complete! You've visited all buildings and hangout spots.");
            return;
        }
        Building b = BUILDINGS.get(tourIndex++);
        view.flyTo(b);
        list.setSelectedValue(b, true);
        showDetails(b);
    }

    private void stopTour() {
        if (tourTimer.isRunning()) tourTimer.stop();
        tourButton.setSelected(false);
        tourButton.setText("Start Guided Tour");
    }

    private void showHelp() {
        view.keys.clear();
        JOptionPane.showMessageDialog(this,
            "--- EXPLORATION CONTROLS ---\n"
          + "W / Up : walk forward\n"
          + "S / Down : walk backward\n"
          + "A / D : step sideways (strafe)\n"
          + "Left / Right : turn camera\n"
          + "Mouse drag : look around 360 deg (up, down, turn)\n"
          + "Mouse wheel : rise above the campus or come back down\n"
          + "Overview button : bird's-eye view.  Click a name tag to fly there.\n"
          + "Shift : run\n\n"
          + "--- SIT / STAND SYSTEM ---\n"
          + "C / Space / 'Sit Down' button : Sit down or stand up.\n"
          + "  * Near benches or meet-up seats:\n"
          + "    you automatically take the seat facing forward!\n"
          + "  * Away from furniture: you sit down comfortably on the grass.\n"
          + "  * Press W/S/A/D, C or Space anytime to stand back up.\n\n"
          + "--- REAL RIT KUTHAMBAKKAM SURROUNDINGS ---\n"
          + "  * West : 4-lane NH-48 Chennai-Bengaluru Highway with RIT buses & distant EVP buildings.\n"
          + "  * East : Open green land and coconut palm groves.\n"
          + "  * Campus : Steel astronaut sculpture, rooftop solar panels & red-earth outskirts.\n\n"
          + "--- PLACES ---\n"
          + "  Green Building (left), A-Block (right), College Shop and 3 meet-up spots between the Green Building and the B-Block,\n"
          + "  B-Block (behind the end of the left road), the back row (EPL LAB, MEC LAB, Girls Mess, Steve Jobs) and C-Block.\n\n"
          + "--- PEOPLE & DIALOGUE ---\n"
          + "Near a person: press 1-4 for quick replies, or Enter to type your own question!\n",
            "How to Explore & Hangout", JOptionPane.INFORMATION_MESSAGE);
        view.requestFocusInWindow();
    }

    public static void main(String[] args) {
        SwingUtilities.invokeLater(() -> {
            VRCampusExplorer app = new VRCampusExplorer();
            app.setVisible(true);
            app.view.requestFocusInWindow();
        });
    }
}
