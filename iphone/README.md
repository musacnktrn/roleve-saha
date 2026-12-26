# Eşik · iPhone ve mobil web

[Eşik’i aç](https://musacnktrn.github.io/roleve-saha/esik/) · [Rölöve Saha](https://musacnktrn.github.io/roleve-saha/)

Mobil web uygulaması kendi başlangıç adresi, çevrimdışı önbelleği ve yerel proje veritabanıyla açılır. Safari’de Paylaş → Ana Ekrana Ekle → Web Uygulaması Olarak Aç → Ekle yolunu izleyin. İlk açılışta internet gerekir. Web sürümünde doğrudan LiDAR taraması bulunmaz.

## Salon taraması

iPhone uygulamasında **Salonu tara** ile proje, oda ve katı girin. **Kamera ve LiDAR** ekranında **Odayı tara · RoomPlan** seçeneği duvar, zemin ve açıklıklar için kullanılır. Duvar birleşimlerini, kapı ve pencereleri yavaşça gösterin. **Ayrıntı ağı · LiDAR** yakın yüzeyler içindir. Dış çekimde **Dış cephe → Cephe ekle → Kamera ve LiDAR** yolunu izleyin. Sensör ve takip koşulları sonucu etkiler. Cam, ayna ve erişilemeyen yüzeylerde eksikler olabilir.

Web sürümünde **Tarama dosyası aç** ile cihazdaki sıkıştırılmamış üçgenli GLB veya OBJ dosyasını seçin. Dosyadaki geometri tek parça olarak içe alınır. GLB metre ve Y yukarı kabul edilir. OBJ için birimi ve yukarı yönü seçin. Dosya sınırları 80 MiB, 250.000 köşe ve 180.000 üçgendir. Doku, renk, sıkıştırılmış ağlar ve yüz içermeyen nokta bulutları desteklenmez. Büyük taramaları odalara bölün. Geometri dosyası LiDAR ile çekilmiş olmayı kanıtlamaz.

**Ölç** aracında iki görünen yüzeye dokunun. Yaklaşmak için iki parmak kullanın. **Ölçü gir** ile metre veya lazer değerini birimini kontrol ederek kaydedin. Önce bilinen iki uzunluğu bağımsız karşılaştırın. Kayıtlı ölçü ile geometrinin düzeltilmesi ayrı işlemlerdir. Kat ve parça bağlantılarını bağımsız kontrol noktasında doğrulayın.

## Kendi iPhone’unuza kurulum

1. [Mac ve iPhone ile uyumlu Xcode](https://developer.apple.com/xcode/system-requirements) kurun. İlk çalıştırmada iOS bileşenlerini tamamlayın. Hedef iOS 18 ve üstüdür. Gerçek çekim LiDAR destekli iPhone gerektirir.
2. Xcode → Settings → Apple Accounts üzerinden kendi Apple hesabınızı ekleyin. iPhone’u bağlayın, güveni onaylayın ve gerekirse [Geliştirici Modu](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device) özelliğini açın.
3. `iphone/Native/Esik.xcodeproj` dosyasını Xcode’da açın. Esik hedefinde Signing & Capabilities altında Automatically manage signing ve kendi Personal Team’inizi seçin. Kimlik kullanımdaysa benzersiz bir Bundle Identifier belirleyin. Uygulama kimliğini daha sonra koruyun.
4. Hedef olarak fiziksel iPhone’unuzu seçip Run (⌘R) kullanın. Kamera iznini telefonda onaylayın. [Ücretsiz Apple hesabında](https://developer.apple.com/help/account/basics/about-your-developer-account/) kurulum profili yedi gün geçerlidir. Süre sonunda aynı hesap ve uygulama kimliğiyle tekrar derleyip yükleyin.

Projeler GitHub’a yüklenmez. Tarayıcı, web uygulaması ve yerel iPhone uygulaması arasında otomatik aktarım yoktur. Ayarlar → Yedek al üzerinden kopyanızı Dosyalar’a kaydedin. Yedekler şifrelenmemiştir ve fotoğrafları içerebilir. Telefonu, uygulamayı ya da tarayıcı verisini silmeden önce ayrı bir kopya alın.

## Kaynaktan üretim

Depo kökünde `python3 iphone/build.py` iPhone için paketlenen HTML ve `docs/esik/` web sürümünü üretir. `node --test iphone/Core/lidar.test.cjs` aktarımı sınar. GitHub Actions iş akışı iPhone kaynaklarını imza olmadan derler. Fiziksel sensör ve ölçü doğruluğu ayrıca gerçek cihazda sınanmalıdır.
