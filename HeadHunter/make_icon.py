# Generates icon.png + icon.ico — crosshair headhunter design, no AI needed
from PIL import Image, ImageDraw

S = 512
img = Image.new("RGBA", (S, S), (13, 15, 20, 255))
d = ImageDraw.Draw(img)

# dark circle bg
cx, cy, R = S//2, S//2, S//2 - 20
d.ellipse([cx-R, cy-R, cx+R, cy+R], fill=(22, 26, 36, 255))
d.ellipse([cx-R, cy-R, cx+R, cy+R], outline=(230, 57, 70, 255), width=8)

# head silhouette
hw, hh = 110, 140          # half-width/height of head
hx, hy = cx, cy + 30
d.rounded_rectangle([hx-hw, hy-hh, hx+hw, hy+hh], radius=70, fill=(60, 66, 82, 255))

# crosshair outer ring
r1 = 150
d.ellipse([cx-r1, cy-r1, cx+r1, cy+r1], outline=(230, 57, 70, 255), width=10)
# crosshair ticks
tick, gap = 45, 90
for dx, dy in [(1,0),(-1,0),(0,1),(0,-1)]:
    x0, y0 = cx + dx*gap, cy + dy*gap
    x1, y1 = cx + dx*(gap+tick), cy + dy*(gap+tick)
    d.line([x0, y0, x1, y1], fill=(230, 57, 70, 255), width=12)
# center dot
d.ellipse([cx-14, cy-14, cx+14, cy+14], fill=(230, 57, 70, 255))
d.ellipse([cx-6, cy-6, cx+6, cy+6], fill=(255, 255, 255, 255))

img.save("icon.png")

# multi-size ICO
sizes = [(256,256),(128,128),(64,64),(48,48),(32,32),(16,16)]
img.save("icon.ico", sizes=sizes)
print("icon.png + icon.ico created")
