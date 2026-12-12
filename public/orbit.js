// Orthographic projection, centered on India. Land mask from Natural Earth 1:110m.
(() => {
  const canvas = document.querySelector('.planet canvas');
  const ctx = canvas.getContext('2d');
  const rad = Math.PI / 180;
  const tilt = 19 * rad;
  function project(lat, lon) {
    const a = lat * rad, b = (lon - 81) * rad;
    const x = Math.cos(a) * Math.sin(b);
    const z = Math.cos(a) * Math.cos(b);
    const y = Math.sin(a) * Math.cos(tilt) - z * Math.sin(tilt);
    return [300 + 248*x, 300 - 248*y, Math.sin(a)*Math.sin(tilt)+z*Math.cos(tilt)];
  }

  const land = new Image();
  land.onload = () => {
    const mask = document.createElement('canvas');
    mask.width = land.width;
    mask.height = land.height;
    const m = mask.getContext('2d');
    m.drawImage(land,0,0);
    const pixels = m.getImageData(0,0,land.width,land.height).data;
    ctx.scale(2,2);
    const gradient = ctx.createLinearGradient(100,100,460,485);
    gradient.addColorStop(0,'#239eff');
    gradient.addColorStop(.45,'#86ffff');
    gradient.addColorStop(.7,'#2a9aff');
    gradient.addColorStop(1,'#995bff');
    ctx.strokeStyle = ctx.fillStyle = gradient;
    ctx.lineWidth = .55;
    ctx.globalAlpha = .36;
    for(let i=-180;i<180;i+=15) {
      for(const meridian of [true,false]) {
        if(!meridian && Math.abs(i)>=90) continue;
        ctx.beginPath();
        let pen = false;
        for(let t=-180;t<=180;t++) {
          if(meridian && Math.abs(t)>90) continue;
          const [x,y,z] = meridian ? project(t,i) : project(i,t);
          if(z>0) pen ? ctx.lineTo(x,y) : ctx.moveTo(x,y);
          pen = z>0;
        }
        ctx.stroke();
      }
    }
    for(let lat=-89;lat<90;lat+=1.02) {
      for(let lon=-180;lon<180;lon+=1.02/Math.cos(lat*rad)) {
        const [x,y,z] = project(lat,lon);
        if(z<=0) continue;
        const index = Math.floor((90-lat)*4)*land.width+Math.floor((lon+180)*4);
        if(!pixels[index*4]) continue;
        ctx.globalAlpha = .48+.5*Math.random();
        ctx.beginPath();
        ctx.arc(x,y,.5+.95*z,0,Math.PI*2);
        ctx.fill();
      }
    }
    ctx.globalAlpha=1;
    ctx.lineWidth=1.75;
    ctx.shadowColor='#44dbff';
    ctx.shadowBlur=16;
    ctx.beginPath();
    ctx.arc(300,300,248,0,2*Math.PI);
    ctx.stroke();
  };
  land.src='/land.png';

  capitalLocations.then(cities => {
    const pin = document.querySelector('.beacon');
    function position() {
      const city = cities.find(item=>item.name===capitalSelect.value);
      pin.hidden = !city;
      if (!city) return;
      const [x,y] = project(...city.coordinates);
      pin.style.left = x/6+'%';
      pin.style.top = y/6+'%';
    }
    document.addEventListener('airwatch:capital',position);
    position();
  }).catch(()=>{ /* The city selector reports loading errors. */ });
})();
