package cc.biber.kosit;

import net.sf.saxon.s9api.Axis;
import net.sf.saxon.s9api.QName;
import net.sf.saxon.s9api.XdmNode;
import net.sf.saxon.s9api.XdmNodeKind;
import net.sf.saxon.s9api.XdmSequenceIterator;

import javax.xml.stream.XMLOutputFactory;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamWriter;
import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Liest aus dem semantischen Modell der KoSIT-Visualisierung je Element mit {@code xr:id} (BT-n oder BG-n) den
 * exakten Quellpfad {@code xr:src} und schreibt die Liste als
 * {@code <begriffe><begriff id="BT-1" bezeichnung="Rechnungsnummer" src="/rsm:…/ram:ID"/></begriffe>}.
 *
 * Die deutschen Bezeichnungen stammen aus {@code l10n/de.xml} der Visualisierung
 * ({@code <entry key="xr:Invoice_number" id="BT-1">Rechnungsnummer</entry>}), gesucht über
 * {@code xr:<lokaler Name>}, sonst über die Id. Für manche Gruppen (BG) fehlt dort ein Eintrag; deren Bezeichnung bleibt leer.
 */
final class Begriffe {

    static final String NS_XR = "urn:ce.eu:en16931:2017:xoev-de:kosit:standard:xrechnung-1";
    private static final QName XR_ID = new QName(NS_XR, "id");
    private static final QName XR_SRC = new QName(NS_XR, "src");
    private static final QName KEY = new QName("key");
    private static final QName ID = new QName("id");

    private final Map<String, String> nachSchluessel = new HashMap<>();
    private final Map<String, String> nachId = new HashMap<>();

    Begriffe(XdmNode l10n) {
        XdmSequenceIterator<XdmNode> knoten = l10n.axisIterator(Axis.DESCENDANT);
        while (knoten.hasNext()) {
            XdmNode eintrag = knoten.next();
            if (eintrag.getNodeKind() != XdmNodeKind.ELEMENT || !"entry".equals(eintrag.getNodeName().getLocalName())) {
                continue;
            }
            String text = eintrag.getStringValue().trim();
            String schluessel = eintrag.getAttributeValue(KEY);
            String id = eintrag.getAttributeValue(ID);
            if (schluessel != null) nachSchluessel.putIfAbsent(schluessel, text);
            if (id != null) nachId.putIfAbsent(id, text);
        }
    }

    byte[] schreibe(XdmNode modell) throws XMLStreamException {
        ByteArrayOutputStream ausgabe = new ByteArrayOutputStream();
        XMLStreamWriter schreiber = XMLOutputFactory.newInstance().createXMLStreamWriter(ausgabe, "UTF-8");
        schreiber.writeStartDocument("UTF-8", "1.0");
        schreiber.writeStartElement("begriffe");
        XdmSequenceIterator<XdmNode> knoten = modell.axisIterator(Axis.DESCENDANT);
        while (knoten.hasNext()) {
            XdmNode element = knoten.next();
            if (element.getNodeKind() != XdmNodeKind.ELEMENT) continue;
            String id = element.getAttributeValue(XR_ID);
            String src = element.getAttributeValue(XR_SRC);
            if (id == null || id.isBlank() || src == null || src.isBlank()) continue;
            schreiber.writeEmptyElement("begriff");
            schreiber.writeAttribute("id", id);
            schreiber.writeAttribute("bezeichnung", bezeichnung(element.getNodeName().getLocalName(), id));
            schreiber.writeAttribute("src", src);
        }
        schreiber.writeEndElement();
        schreiber.writeEndDocument();
        schreiber.close();
        return ausgabe.toByteArray();
    }

    private String bezeichnung(String lokalerName, String id) {
        String text = nachSchluessel.get("xr:" + lokalerName);
        if (text == null) text = nachId.get(id);
        return text == null ? "" : text;
    }
}
